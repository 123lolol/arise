// Reconstructs a DayInput from Supabase tables so both Edge Functions and the
// local PP rework script compute scores identically.

import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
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
} from './scoring/index.ts';

interface EventRow {
  task_id: string;
  event_type: 'start' | 'pause' | 'stop';
  occurred_at: string;
}

export function eventsToIntervals(events: EventRow[], fallbackEnd: number): Interval[] {
  const sorted = [...events].sort((a, b) => Date.parse(a.occurred_at) - Date.parse(b.occurred_at));
  const out: Interval[] = [];
  let openStart: number | null = null;
  for (const e of sorted) {
    const t = Date.parse(e.occurred_at);
    if (e.event_type === 'start') {
      if (openStart == null) openStart = t;
    } else if (openStart != null) {
      if (t > openStart) out.push({ start: openStart, end: t });
      openStart = null;
    }
  }
  if (openStart != null && fallbackEnd > openStart) {
    out.push({ start: openStart, end: fallbackEnd });
  }
  return out;
}

export async function loadDayInput(service: SupabaseClient, dayMapId: string) {
  const { data: dayMap, error: dayErr } = await service
    .from('day_maps')
    .select('*')
    .eq('id', dayMapId)
    .single();
  if (dayErr || !dayMap) throw new Error(`Day map not found: ${dayMapId}`);

  const [{ data: profile }, { data: tasks }, { data: breaks }] = await Promise.all([
    service.from('profiles').select('trust_score, sleep_goal_hours').eq('id', dayMap.user_id).single(),
    service.from('tasks').select('*').eq('day_map_id', dayMapId).order('sort_order', { ascending: true }),
    service.from('breaks').select('*').eq('day_map_id', dayMapId),
  ]);

  const taskIds = (tasks ?? []).map((t: { id: string }) => t.id);
  const [{ data: events }, { data: submissions }] = taskIds.length
    ? await Promise.all([
        service.from('task_events').select('*').in('task_id', taskIds),
        service.from('submissions').select('*').in('task_id', taskIds),
      ])
    : [{ data: [] }, { data: [] }];

  const subIds = (submissions ?? []).map((s: { id: string }) => s.id);
  const { data: evals } = subIds.length
    ? await service.from('ai_evaluations').select('*').in('submission_id', subIds).order('created_at', { ascending: false })
    : { data: [] };

  const evalBySub = new Map<string, Record<string, unknown>>();
  for (const ev of evals ?? []) {
    if (!evalBySub.has(ev.submission_id)) evalBySub.set(ev.submission_id, ev);
  }
  const subByTask = new Map<string, Record<string, unknown>>();
  for (const s of submissions ?? []) subByTask.set(s.task_id, s);

  const wakeAt = Date.parse(dayMap.wake_at);
  const sleepAt = dayMap.sleep_at ? Date.parse(dayMap.sleep_at) : Date.now();

  const taskInputs: TaskInput[] = (tasks ?? []).map((t: Record<string, unknown>) => {
    const sub = subByTask.get(String(t.id));
    const ev = sub ? evalBySub.get(String(sub.id)) : undefined;
    const tEvents = (events ?? []).filter((e: EventRow) => e.task_id === t.id);
    const completedAt = sub ? Date.parse(String(sub.completed_at)) : null;
    const stars = !t.ranked && ev?.stars_estimate != null ? Number(ev.stars_estimate) : Number(t.stars);

    return {
      id: String(t.id),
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
      intervals: eventsToIntervals(tEvents, completedAt ?? sleepAt),
      manualMinutes: sub?.manual_minutes != null ? Number(sub.manual_minutes) : undefined,
      completedAt,
      skillWeights: (t.skill_weights as Record<string, number>) ?? {},
      goalLinked: Boolean(t.goal_id),
    };
  });

  const dayInput: DayInput = {
    wakeAt,
    sleepAt,
    sleepHours: dayMap.sleep_hours != null ? Number(dayMap.sleep_hours) : null,
    sleepGoalHours: Number(dayMap.sleep_goal_hours ?? profile?.sleep_goal_hours ?? 8),
    breaks: (breaks ?? []).map((b: Record<string, unknown>) => ({
      start: Date.parse(String(b.start_at)),
      end: b.end_at ? Date.parse(String(b.end_at)) : sleepAt,
    })),
    tasks: taskInputs,
    trust: Number(profile?.trust_score ?? 1),
    mods: Array.isArray(dayMap.mods) ? dayMap.mods : [],
  };

  return { dayMap, dayInput, subByTask };
}

export async function scoreAndPersistDay(service: SupabaseClient, dayMapId: string, version: string) {
  const cfg = getConfig(version);
  const { dayMap, dayInput, subByTask } = await loadDayInput(service, dayMapId);
  const result = computeDay(dayInput, cfg);

  const taskScoreRows = result.tasks
    .map((tr) => {
      const sub = subByTask.get(tr.id);
      if (!sub) return null;
      return {
        submission_id: String(sub.id),
        pp_version: version,
        judgement: tr.judgement,
        accuracy: tr.accuracy,
        hits: tr.hits,
        pp: tr.pp,
        score: tr.score,
        factors: tr.factors,
        computed_at: new Date().toISOString(),
      };
    })
    .filter(Boolean);

  if (taskScoreRows.length > 0) {
    const { error } = await service.from('task_scores').upsert(taskScoreRows, { onConflict: 'submission_id,pp_version' });
    if (error) throw error;
  }

  const { error: dayErr } = await service.from('day_scores').upsert(
    {
      day_map_id: dayMapId,
      user_id: dayMap.user_id,
      pp_version: version,
      pp: result.pp,
      score: result.score,
      accuracy: result.accuracy,
      grade: result.grade,
      max_combo: result.maxCombo,
      possible_combo: result.possibleCombo,
      combo_breaks: result.comboBreaks,
      full_combo: result.fullCombo,
      focus_density: result.focusDensity,
      productive_minutes: result.productiveMinutes,
      awake_minutes: result.awakeMinutes,
      sleep_goal_met: result.sleepGoalMet,
      counts: result.counts,
      skill_pp: result.skillPP,
      factors: result.factors,
      computed_at: new Date().toISOString(),
    },
    { onConflict: 'day_map_id,pp_version' },
  );
  if (dayErr) throw dayErr;

  return { dayMap, result };
}

/** Recompute a player's aggregate stats + recompute percentiles across all active players. */
export async function recomputePlayerAndLeaderboard(service: SupabaseClient, userId: string, version: string) {
  const cfg = getConfig(version);

  const { data: dayScores } = await service
    .from('day_scores')
    .select('day_map_id, pp, score, skill_pp, day_maps!inner(wake_at, status)')
    .eq('user_id', userId)
    .eq('pp_version', version);

  const finished = (dayScores ?? []).filter(
    (d: Record<string, unknown>) => (d.day_maps as { status?: string })?.status === 'finished',
  );

  const totalPP = weightedTotal(
    finished.map((d: Record<string, unknown>) => Number(d.pp)),
    cfg,
  );
  const totalScore = finished.reduce((s: number, d: Record<string, unknown>) => s + Number(d.score), 0);

  const skillPP = Object.fromEntries(
    SKILLS.map((skill: Skill) => [
      skill,
      weightedTotal(
        finished.map((d: Record<string, unknown>) => Number((d.skill_pp as Record<string, number>)?.[skill] ?? 0)),
        cfg,
      ),
    ]),
  );

  // Streak: consecutive UTC calendar days with a finished map
  const dates = Array.from(
    new Set(
      finished.map((d: Record<string, unknown>) =>
        new Date(String((d.day_maps as { wake_at: string }).wake_at)).toISOString().slice(0, 10),
      ),
    ),
  ).sort();

  let bestStreak = 0;
  let run = 0;
  let prevDay: number | null = null;
  for (const iso of dates) {
    const dayNum = Math.floor(Date.parse(iso + 'T00:00:00Z') / 86_400_000);
    run = prevDay != null && dayNum === prevDay + 1 ? run + 1 : 1;
    bestStreak = Math.max(bestStreak, run);
    prevDay = dayNum;
  }
  const todayNum = Math.floor(Date.now() / 86_400_000);
  const currentStreak = prevDay != null && todayNum - prevDay <= 1 ? run : 0;

  await service.from('player_stats').upsert(
    {
      user_id: userId,
      pp_version: version,
      total_pp: totalPP,
      total_score: Math.round(totalScore),
      skill_pp: skillPP,
      streak: currentStreak,
      best_streak: bestStreak,
      active_days: finished.length,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id,pp_version' },
  );

  // Refresh global ranks + percentiles + Hunter Rank
  const { data: allStats } = await service
    .from('player_stats')
    .select('user_id, total_pp')
    .eq('pp_version', version)
    .order('total_pp', { ascending: false });

  const list = allStats ?? [];
  const totalPlayers = list.length;
  for (let i = 0; i < totalPlayers; i++) {
    const pos = i + 1;
    const pct = totalPlayers <= 1 ? 1 : (totalPlayers - pos) / (totalPlayers - 1);
    const rank = hunterRank(pct, pos);
    await service
      .from('player_stats')
      .update({ rank_position: pos, percentile: Math.round(pct * 100000) / 100000, hunter_rank: rank })
      .eq('user_id', list[i].user_id)
      .eq('pp_version', version);
  }
}
