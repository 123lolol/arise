/**
 * ARISE PP Rework Script
 *
 * Recomputes all task_scores, day_scores, and player_stats for a given scoring version
 * from the stored raw inputs + AI evaluations (NO Gemini calls needed).
 *
 * Usage:
 *   $env:SUPABASE_URL="https://YOUR_PROJECT.supabase.co"
 *   $env:SUPABASE_SERVICE_ROLE_KEY="YOUR_SERVICE_ROLE_KEY"
 *   node scripts/recalc-pp.ts --version v1 --dry-run
 *   node scripts/recalc-pp.ts --version v1
 *   node scripts/recalc-pp.ts --version v2 --activate
 */

import {
  SKILLS,
  computeDay,
  getConfig,
  hunterRank,
  weightedTotal,
  type DayInput,
  type Interval,
  type Skill,
  type TaskInput,
} from '../supabase/functions/_shared/scoring/index.ts';

const args = process.argv.slice(2);
const getArg = (flag: string, fallback?: string) => {
  const idx = args.indexOf(flag);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
};
const version = getArg('--version', 'v1')!;
const dryRun = args.includes('--dry-run');
const activate = args.includes('--activate');

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment.');
  process.exit(1);
}

const headers = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  'Content-Type': 'application/json',
  Prefer: 'resolution=merge-duplicates',
};

async function restGet<T>(path: string): Promise<T> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers });
  if (!res.ok) throw new Error(`GET ${path} failed (${res.status}): ${await res.text()}`);
  return res.json() as Promise<T>;
}

async function restUpsert(table: string, rows: unknown[], onConflict: string) {
  if (rows.length === 0) return;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?on_conflict=${encodeURIComponent(onConflict)}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(rows),
  });
  if (!res.ok) throw new Error(`UPSERT ${table} failed (${res.status}): ${await res.text()}`);
}

interface EventRow {
  task_id: string;
  event_type: 'start' | 'pause' | 'stop';
  occurred_at: string;
}

function eventsToIntervals(events: EventRow[], fallbackEnd: number): Interval[] {
  const sorted = [...events].sort((a, b) => Date.parse(a.occurred_at) - Date.parse(b.occurred_at));
  const out: Interval[] = [];
  let open: number | null = null;
  for (const e of sorted) {
    const t = Date.parse(e.occurred_at);
    if (e.event_type === 'start') {
      if (open == null) open = t;
    } else if (open != null) {
      if (t > open) out.push({ start: open, end: t });
      open = null;
    }
  }
  if (open != null && fallbackEnd > open) out.push({ start: open, end: fallbackEnd });
  return out;
}

async function main() {
  const cfg = getConfig(version);
  console.log(`ARISE PP Rework -> version=${version} dryRun=${dryRun} activate=${activate}`);

  const [profiles, dayMaps, tasks, events, breaks, submissions, evals, currentStats] = await Promise.all([
    restGet<Array<{ id: string; display_name: string; trust_score: number; sleep_goal_hours: number }>>(
      'profiles?select=id,display_name,trust_score,sleep_goal_hours',
    ),
    restGet<Array<Record<string, unknown>>>('day_maps?select=*&status=eq.finished&order=wake_at.asc'),
    restGet<Array<Record<string, unknown>>>('tasks?select=*'),
    restGet<Array<EventRow>>('task_events?select=task_id,event_type,occurred_at'),
    restGet<Array<Record<string, unknown>>>('breaks?select=*'),
    restGet<Array<Record<string, unknown>>>('submissions?select=*'),
    restGet<Array<Record<string, unknown>>>('ai_evaluations?select=*&order=created_at.desc'),
    restGet<Array<{ user_id: string; total_pp: number; pp_version: string }>>('player_stats?select=user_id,total_pp,pp_version'),
  ]);

  const profileMap = new Map(profiles.map((p) => [p.id, p]));
  const tasksByDay = new Map<string, Array<Record<string, unknown>>>();
  for (const t of tasks) {
    const id = String(t.day_map_id);
    if (!tasksByDay.has(id)) tasksByDay.set(id, []);
    tasksByDay.get(id)!.push(t);
  }
  const breaksByDay = new Map<string, Array<Record<string, unknown>>>();
  for (const b of breaks) {
    const id = String(b.day_map_id);
    if (!breaksByDay.has(id)) breaksByDay.set(id, []);
    breaksByDay.get(id)!.push(b);
  }
  const eventsByTask = new Map<string, EventRow[]>();
  for (const e of events) {
    if (!eventsByTask.has(e.task_id)) eventsByTask.set(e.task_id, []);
    eventsByTask.get(e.task_id)!.push(e);
  }
  const subByTask = new Map(submissions.map((s) => [String(s.task_id), s]));
  const evalBySub = new Map<string, Record<string, unknown>>();
  for (const ev of evals) {
    const sid = String(ev.submission_id);
    if (!evalBySub.has(sid)) evalBySub.set(sid, ev);
  }

  const taskScoreRows: unknown[] = [];
  const dayScoreRows: unknown[] = [];
  const userDays = new Map<string, Array<{ wakeAt: string; pp: number; score: number; skillPP: Record<Skill, number> }>>();

  for (const dm of dayMaps) {
    const dayId = String(dm.id);
    const userId = String(dm.user_id);
    const prof = profileMap.get(userId);
    const wakeAt = Date.parse(String(dm.wake_at));
    const sleepAt = dm.sleep_at ? Date.parse(String(dm.sleep_at)) : wakeAt + 16 * 3_600_000;

    const dayTasks: TaskInput[] = (tasksByDay.get(dayId) ?? []).map((t) => {
      const tid = String(t.id);
      const sub = subByTask.get(tid);
      const ev = sub ? evalBySub.get(String(sub.id)) : undefined;
      const completedAt = sub ? Date.parse(String(sub.completed_at)) : null;
      const stars = !t.ranked && ev?.stars_estimate != null ? Number(ev.stars_estimate) : Number(t.stars);
      return {
        id: tid,
        title: String(t.title),
        stars,
        estimatedMinutes: Number(t.estimated_minutes),
        chunks: Number(t.chunks),
        completedChunks: Number(t.completed_chunks ?? 0),
        completion: sub ? Number(sub.completion) : 0,
        quality: ev ? Number(ev.quality) : 1,
        proofAccepted: ev ? Boolean(ev.proof_accepted) : false,
        ranked: Boolean(t.ranked),
        origin: t.origin === 'sudden' ? 'sudden' : 'planned',
        intervals: eventsToIntervals(eventsByTask.get(tid) ?? [], completedAt ?? sleepAt),
        manualMinutes: sub?.manual_minutes != null ? Number(sub.manual_minutes) : undefined,
        completedAt,
        skillWeights: (t.skill_weights as Record<string, number>) ?? {},
        goalLinked: Boolean(t.goal_id),
      };
    });

    const input: DayInput = {
      wakeAt,
      sleepAt,
      sleepHours: dm.sleep_hours != null ? Number(dm.sleep_hours) : null,
      sleepGoalHours: Number(dm.sleep_goal_hours ?? prof?.sleep_goal_hours ?? 8),
      breaks: (breaksByDay.get(dayId) ?? []).map((b) => ({
        start: Date.parse(String(b.start_at)),
        end: b.end_at ? Date.parse(String(b.end_at)) : sleepAt,
      })),
      tasks: dayTasks,
      trust: Number(prof?.trust_score ?? 1),
      mods: Array.isArray(dm.mods) ? (dm.mods as Array<'HR' | 'DT' | 'SD' | 'NF'>) : [],
    };

    const res = computeDay(input, cfg);
    const nowIso = new Date().toISOString();

    for (const tr of res.tasks) {
      const sub = subByTask.get(tr.id);
      if (!sub) continue;
      taskScoreRows.push({
        submission_id: String(sub.id),
        pp_version: version,
        judgement: tr.judgement,
        accuracy: tr.accuracy,
        hits: tr.hits,
        pp: tr.pp,
        score: tr.score,
        factors: tr.factors,
        computed_at: nowIso,
      });
    }

    dayScoreRows.push({
      day_map_id: dayId,
      user_id: userId,
      pp_version: version,
      pp: res.pp,
      score: res.score,
      accuracy: res.accuracy,
      grade: res.grade,
      max_combo: res.maxCombo,
      possible_combo: res.possibleCombo,
      combo_breaks: res.comboBreaks,
      full_combo: res.fullCombo,
      focus_density: res.focusDensity,
      productive_minutes: res.productiveMinutes,
      awake_minutes: res.awakeMinutes,
      sleep_goal_met: res.sleepGoalMet,
      counts: res.counts,
      skill_pp: res.skillPP,
      factors: res.factors,
      computed_at: nowIso,
    });

    if (!userDays.has(userId)) userDays.set(userId, []);
    userDays.get(userId)!.push({ wakeAt: String(dm.wake_at), pp: res.pp, score: res.score, skillPP: res.skillPP });
  }

  // Aggregate per player
  const aggregated = Array.from(userDays.entries()).map(([userId, days]) => {
    const totalPP = weightedTotal(days.map((d) => d.pp), cfg);
    const totalScore = Math.round(days.reduce((s, d) => s + d.score, 0));
    const skillPP = Object.fromEntries(
      SKILLS.map((sk) => [sk, weightedTotal(days.map((d) => d.skillPP[sk]), cfg)]),
    );

    const dates = Array.from(new Set(days.map((d) => new Date(d.wakeAt).toISOString().slice(0, 10)))).sort();
    let best = 0;
    let run = 0;
    let prev: number | null = null;
    for (const iso of dates) {
      const n = Math.floor(Date.parse(iso + 'T00:00:00Z') / 86_400_000);
      run = prev != null && n === prev + 1 ? run + 1 : 1;
      best = Math.max(best, run);
      prev = n;
    }
    const todayNum = Math.floor(Date.now() / 86_400_000);
    const streak = prev != null && todayNum - prev <= 1 ? run : 0;

    return { userId, totalPP, totalScore, skillPP, streak, bestStreak: best, activeDays: days.length };
  });

  aggregated.sort((a, b) => b.totalPP - a.totalPP);
  const oldPPByUser = new Map(currentStats.map((s) => [s.user_id, Number(s.total_pp)]));

  const statRows = aggregated.map((p, idx) => {
    const pos = idx + 1;
    const pct = aggregated.length <= 1 ? 1 : (aggregated.length - pos) / (aggregated.length - 1);
    return {
      user_id: p.userId,
      pp_version: version,
      total_pp: p.totalPP,
      total_score: p.totalScore,
      skill_pp: p.skillPP,
      streak: p.streak,
      best_streak: p.bestStreak,
      active_days: p.activeDays,
      percentile: Math.round(pct * 100000) / 100000,
      rank_position: pos,
      hunter_rank: hunterRank(pct, pos),
      updated_at: new Date().toISOString(),
    };
  });

  console.log(`\nRecomputed ${dayScoreRows.length} days across ${statRows.length} players:`);
  for (const row of statRows.slice(0, 20)) {
    const name = profileMap.get(row.user_id)?.display_name ?? row.user_id.slice(0, 8);
    const prev = oldPPByUser.get(row.user_id) ?? 0;
    const diff = Math.round((row.total_pp - prev) * 100) / 100;
    console.log(
      `  #${String(row.rank_position).padEnd(3)} ${name.padEnd(18)} ${String(row.total_pp).padStart(8)} PP (${diff >= 0 ? '+' : ''}${diff})  [${row.hunter_rank}]`,
    );
  }

  if (dryRun) {
    console.log('\nDry run complete. No database rows modified.');
    return;
  }

  await restUpsert('pp_versions', [{ version, is_active: activate, notes: `Recalculated via scripts/recalc-pp.ts` }], 'version');
  await restUpsert('task_scores', taskScoreRows, 'submission_id,pp_version');
  await restUpsert('day_scores', dayScoreRows, 'day_map_id,pp_version');
  await restUpsert('player_stats', statRows, 'user_id,pp_version');

  if (activate) {
    await fetch(`${SUPABASE_URL}/rest/v1/pp_versions?version=neq.${encodeURIComponent(version)}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ is_active: false }),
    });
  }

  console.log('\nRework persisted successfully.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
