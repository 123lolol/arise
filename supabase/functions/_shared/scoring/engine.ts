// ARISE scoring engine. Pure functions only – no I/O.
// Score  = osu!-style "ranked score": cumulative, heavily driven by combo.
// PP     = performance: difficulty × accuracy × length, top-100 days weighted.

import type { ScoringConfig } from './config.ts';
import {
  DAY_MODS,
  SKILLS,
  type DayInput,
  type DayMod,
  type DayResult,
  type Grade,
  type Interval,
  type Judgement,
  type LiveDayStatus,
  type Skill,
  type SkillWeights,
  type TaskInput,
  type TaskResult,
} from './types.ts';

const MIN = 60_000;

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round2 = (v: number) => Math.round(v * 100) / 100;

/** Remove unknown/duplicate mods and incompatible combinations (NF conflicts with HR and SD). */
export function sanitizeMods(mods?: readonly DayMod[]): DayMod[] {
  if (!mods || mods.length === 0) return [];
  const valid = Array.from(new Set(mods.filter((m): m is DayMod => (DAY_MODS as readonly string[]).includes(m))));
  if (valid.includes('NF')) {
    return valid.filter((m) => m !== 'HR' && m !== 'SD');
  }
  return valid;
}

/** Sort + merge overlapping intervals. */
export function mergeIntervals(list: Interval[]): Interval[] {
  const sorted = list.filter((i) => i.end > i.start).sort((a, b) => a.start - b.start);
  const out: Interval[] = [];
  for (const i of sorted) {
    const last = out[out.length - 1];
    if (last && i.start <= last.end) last.end = Math.max(last.end, i.end);
    else out.push({ ...i });
  }
  return out;
}

/** Clip intervals to [lo, hi]. */
export function clipIntervals(list: Interval[], lo: number, hi: number): Interval[] {
  return list
    .map((i) => ({ start: Math.max(lo, i.start), end: Math.min(hi, i.end) }))
    .filter((i) => i.end > i.start);
}

/** a minus b (both lists merged). */
export function subtractIntervals(a: Interval[], b: Interval[]): Interval[] {
  const bs = mergeIntervals(b);
  const out: Interval[] = [];
  for (const seg of mergeIntervals(a)) {
    let cursor = seg.start;
    for (const cut of bs) {
      if (cut.end <= cursor || cut.start >= seg.end) continue;
      if (cut.start > cursor) out.push({ start: cursor, end: cut.start });
      cursor = Math.max(cursor, cut.end);
    }
    if (cursor < seg.end) out.push({ start: cursor, end: seg.end });
  }
  return out;
}

export const totalMinutes = (list: Interval[]) =>
  mergeIntervals(list).reduce((s, i) => s + (i.end - i.start), 0) / MIN;

export function effectiveGraceMinutes(cfg: ScoringConfig, mods: readonly DayMod[]): number {
  if (mods.includes('HR')) return Math.max(5, cfg.graceMinutes * 0.5);
  if (mods.includes('NF')) return cfg.graceMinutes * 2;
  return cfg.graceMinutes;
}

export function judge(accuracy: number, cfg: ScoringConfig, mods: readonly DayMod[] = []): Judgement {
  const perfectAt = mods.includes('HR') ? Math.min(0.99, cfg.perfectAt + 0.03) : cfg.perfectAt;
  const goodAt = mods.includes('HR') ? Math.min(perfectAt - 0.05, cfg.goodAt + 0.08) : cfg.goodAt;
  if (accuracy >= perfectAt) return 'perfect';
  if (accuracy >= goodAt) return 'good';
  if (accuracy >= cfg.mehAt) return 'meh';
  return 'skipped';
}

export function gradeFor(accuracy: number, fullCombo: boolean): Grade {
  if (accuracy >= 0.999 && fullCombo) return 'SS';
  if (accuracy >= 0.95) return 'S';
  if (accuracy >= 0.9) return 'A';
  if (accuracy >= 0.8) return 'B';
  if (accuracy >= 0.7) return 'C';
  return 'D';
}

export function normalizeWeights(w: SkillWeights): Record<Skill, number> {
  const out = Object.fromEntries(SKILLS.map((s) => [s, 0])) as Record<Skill, number>;
  const sum = SKILLS.reduce((s, k) => s + Math.max(0, w[k] ?? 0), 0);
  for (const k of SKILLS) out[k] = sum > 0 ? Math.max(0, w[k] ?? 0) / sum : 1 / SKILLS.length;
  return out;
}

const isLive = (t: TaskInput) => t.intervals.length > 0;

/** PP + judgement of a single task (score is combo-dependent and done in computeDay). */
export function computeTaskPP(t: TaskInput, cfg: ScoringConfig, trust: number, mods: readonly DayMod[] = []) {
  const stars = clamp(t.stars, 1, cfg.maxStars);
  const chunks = Math.max(1, Math.round(t.chunks));
  const liveChunkFraction =
    t.completedAt == null && (t.completedChunks ?? 0) > 0
      ? clamp((t.completedChunks ?? 0) / chunks, 0, 1)
      : 0;

  const completion = clamp(t.completedAt == null ? liveChunkFraction : t.completion, 0, 1);
  const quality = clamp(t.quality, 0.5, 1);

  const lengthMinutes = Math.max(0, t.estimatedMinutes) * completion;
  const actualMinutes = isLive(t) ? totalMinutes(t.intervals) : Math.max(0, t.manualMinutes ?? 0);

  // Double Time (DT): finish within 85% of estimatedMinutes to hold full accuracy + earn up to 1.25x speed
  const dtActive = mods.includes('DT');
  const dtPenalty =
    dtActive && actualMinutes > 0 && lengthMinutes > 0 && actualMinutes > lengthMinutes * cfg.modDTTimeTarget ? 0.88 : 1;

  const accuracy = completion * quality * dtPenalty;
  const judgement = judge(accuracy, cfg, mods);
  const hits =
    t.completedAt == null
      ? clamp(Math.round(t.completedChunks ?? 0), 0, chunks)
      : judgement === 'skipped'
        ? 0
        : Math.max(1, Math.round(completion * chunks));

  const speedMax = dtActive ? cfg.speedMax + 0.05 : cfg.speedMax;

  const factors: Record<string, number> = {
    base: cfg.starBase * Math.pow(stars, cfg.starExponent),
    duration: Math.log2(1 + lengthMinutes / cfg.durationUnit),
    accuracy,
    speed:
      (t.proofAccepted || dtActive) && actualMinutes > 0 && lengthMinutes > 0
        ? clamp(lengthMinutes / actualMinutes, cfg.speedMin, speedMax)
        : 1,
    verification: t.proofAccepted ? 1 : cfg.noProofFactor,
    ranked: t.ranked ? 1 : cfg.unrankedFactor,
    origin: isLive(t) ? 1 : t.origin === 'planned' ? cfg.plannedNotLiveFactor : cfg.suddenNotLiveFactor,
    goal: t.goalLinked ? cfg.goalLinkedFactor : 1,
    trust: 0.5 + 0.5 * clamp(trust, 0, 1),
  };
  const pp = judgement === 'skipped' ? 0 : Object.values(factors).reduce((a, b) => a * b, 1);
  return { stars, accuracy, judgement, hits, chunks, pp, factors, actualMinutes };
}

interface ComboEvent {
  time: number;
  kind: 'hit' | 'break';
  taskIndex?: number;
}

/** Idle gaps longer than the grace time (not covered by planned breaks) → combo-break timestamps. */
export function findComboBreaks(day: DayInput, cfg: ScoringConfig, sleepAt: number): number[] {
  const mods = sanitizeMods(day.mods);
  const baseGrace = effectiveGraceMinutes(cfg, mods);
  // Only live (timer) work protects the combo; tasks logged after the fact don't.
  const work = mergeIntervals(clipIntervals(day.tasks.filter(isLive).flatMap((t) => t.intervals), day.wakeAt, sleepAt));
  const breaks = clipIntervals(day.breaks, day.wakeAt, sleepAt);
  const out: number[] = [];
  let cursor = day.wakeAt;
  let first = true;
  for (const w of work) {
    if (w.start > cursor) {
      const grace = (baseGrace + (first ? cfg.morningGraceMinutes : 0)) * MIN;
      for (const idle of subtractIntervals([{ start: cursor, end: w.start }], breaks)) {
        if (idle.end - idle.start > grace) out.push(idle.start + grace);
      }
    }
    first = false;
    cursor = Math.max(cursor, w.end);
  }
  // Idle time after the final task before going to sleep doesn't break finished-day combo.
  return out;
}

export function computeDay(day: DayInput, cfg: ScoringConfig): DayResult {
  const mods = sanitizeMods(day.mods);
  const sleepAt = Math.min(day.sleepAt, day.wakeAt + cfg.maxAwakeHours * 60 * MIN);
  const tasks = day.tasks.map((t) => computeTaskPP(t, cfg, day.trust, mods));

  // ---- combo + score timeline ----
  const events: ComboEvent[] = [];
  day.tasks.forEach((t, i) => {
    if (tasks[i].hits > 0) {
      const hitTime =
        t.completedAt ??
        t.intervals[t.intervals.length - 1]?.end ??
        sleepAt;
      events.push({ time: hitTime, kind: 'hit', taskIndex: i });
    }
  });
  const breakTimestamps = findComboBreaks(day, cfg, sleepAt);
  for (const time of breakTimestamps) events.push({ time, kind: 'break' });
  // breaks before hits at the same timestamp
  events.sort((a, b) => a.time - b.time || (a.kind === 'break' ? -1 : 1));

  let modScoreMult = 1;
  if (mods.includes('HR')) modScoreMult *= cfg.modHRScore;
  if (mods.includes('DT')) modScoreMult *= cfg.modDTScore;
  if (mods.includes('SD')) modScoreMult *= cfg.modSDScore;
  if (mods.includes('NF')) modScoreMult *= cfg.modNFScore;

  let combo = 0;
  let maxCombo = 0;
  let comboBreaks = 0;
  const taskScore = new Array(tasks.length).fill(0);
  for (const e of events) {
    if (e.kind === 'break') {
      if (combo > 0) comboBreaks++;
      combo = 0;
      continue;
    }
    const r = tasks[e.taskIndex!];
    const hitKey: 'perfect' | 'good' | 'meh' =
      r.judgement === 'skipped' ? 'good' : r.judgement;
    const value = cfg.hitValue[hitKey];
    for (let h = 0; h < r.hits; h++) {
      taskScore[e.taskIndex!] +=
        value * r.stars * (1 + Math.min(combo, cfg.comboScoreCap) / cfg.comboScoreDivisor) * modScoreMult;
      combo++;
      maxCombo = Math.max(maxCombo, combo);
    }
  }
  const possibleCombo = tasks.reduce((s, t) => s + t.chunks, 0);
  const fullCombo = possibleCombo > 0 && maxCombo === possibleCombo && comboBreaks === 0;

  // ---- day-level multipliers ----
  const awakeMinutes = Math.max(0, (sleepAt - day.wakeAt) / MIN);
  const breakMinutes = totalMinutes(clipIntervals(day.breaks, day.wakeAt, sleepAt));
  const liveProductive = totalMinutes(clipIntervals(day.tasks.flatMap((t) => t.intervals), day.wakeAt, sleepAt));
  const retroProductive = day.tasks
    .filter((t) => !isLive(t) && t.completedAt != null)
    .reduce((s, t) => s + Math.max(0, t.manualMinutes ?? t.estimatedMinutes * t.completion) * 0.5, 0);
  const productiveMinutes = liveProductive + retroProductive;

  // Avoid punishing a brand-new day in its first few minutes
  const effectiveDenominator = Math.max(15, awakeMinutes - breakMinutes);
  const focusDensity = clamp(productiveMinutes / effectiveDenominator, 0, 1);
  const sleepGoalMet = day.sleepHours == null ? null : day.sleepHours >= day.sleepGoalHours - cfg.sleepToleranceHours;

  let modPPMult = 1;
  if (mods.includes('HR')) modPPMult *= cfg.modHRPP;
  if (mods.includes('DT')) modPPMult *= cfg.modDTPP;
  if (mods.includes('SD')) modPPMult *= comboBreaks > 0 ? cfg.modSDFailFactor : cfg.modSDPP;
  if (mods.includes('NF')) modPPMult *= cfg.modNFPP;

  const dayFactors: Record<string, number> = {
    combo: cfg.comboFactorFloor + (1 - cfg.comboFactorFloor) * Math.sqrt(possibleCombo ? maxCombo / possibleCombo : 0),
    focus: cfg.focusFloor + cfg.focusRange * focusDensity,
    sleep: sleepGoalMet === false && !mods.includes('NF') ? cfg.sleepMissFactor : 1,
    fullCombo: fullCombo ? cfg.fullComboBonus : 1,
  };
  if (mods.length > 0) dayFactors.mods = modPPMult;
  const dayMult = Object.values(dayFactors).reduce((a, b) => a * b, 1);

  const skillPP = Object.fromEntries(SKILLS.map((s) => [s, 0])) as Record<Skill, number>;
  const counts: Record<Judgement, number> = { perfect: 0, good: 0, meh: 0, skipped: 0 };
  let accW = 0;
  let accSum = 0;
  const results: TaskResult[] = tasks.map((r, i) => {
    if (day.tasks[i].completedAt != null) counts[r.judgement]++;
    else counts.skipped++;
    const w = r.stars * r.chunks;
    accW += w;
    accSum += w * r.accuracy;
    const weights = normalizeWeights(day.tasks[i].skillWeights);
    for (const s of SKILLS) skillPP[s] += r.pp * dayMult * weights[s];
    return {
      id: day.tasks[i].id,
      judgement: day.tasks[i].completedAt != null ? r.judgement : 'skipped',
      accuracy: round2(r.accuracy),
      hits: r.hits,
      pp: round2(r.pp * dayMult),
      score: Math.round(taskScore[i]),
      factors: Object.fromEntries(Object.entries(r.factors).map(([k, v]) => [k, Math.round(v * 1000) / 1000])),
    };
  });
  const accuracy = accW > 0 ? accSum / accW : 0;
  const pp = tasks.reduce((s, r) => s + r.pp, 0) * dayMult;

  return {
    version: cfg.version,
    pp: round2(pp),
    score: Math.round(taskScore.reduce((a, b) => a + b, 0)),
    accuracy: Math.round(accuracy * 10000) / 10000,
    grade: gradeFor(accuracy, fullCombo),
    currentCombo: combo,
    maxCombo,
    possibleCombo,
    comboBreaks,
    breakTimestamps,
    fullCombo,
    mods,
    focusDensity: Math.round(focusDensity * 1000) / 1000,
    productiveMinutes: Math.round(productiveMinutes),
    awakeMinutes: Math.round(awakeMinutes),
    sleepGoalMet,
    counts,
    skillPP: Object.fromEntries(SKILLS.map((s) => [s, round2(skillPP[s])])) as Record<Skill, number>,
    factors: Object.fromEntries(Object.entries(dayFactors).map(([k, v]) => [k, Math.round(v * 1000) / 1000])),
    tasks: results,
  };
}

/** osu!-style weighted total: best day × 1, 2nd × 0.95, 3rd × 0.95², … (top N only). */
export function weightedTotal(values: number[], cfg: ScoringConfig): number {
  return round2(
    [...values]
      .sort((a, b) => b - a)
      .slice(0, cfg.topDays)
      .reduce((s, v, i) => s + v * Math.pow(cfg.weightDecay, i), 0),
  );
}

/**
 * Single source of truth for the live HUD during an active day:
 * accurately subtracts planned breaks from trailing idle time, tracks currentCombo vs maxCombo,
 * and computes exact grace countdown milliseconds.
 */
export function liveStatus(day: DayInput, cfg: ScoringConfig, now: number): LiveDayStatus {
  const mods = sanitizeMods(day.mods);
  const r = computeDay({ ...day, sleepAt: now }, cfg);

  const work = mergeIntervals(clipIntervals(day.tasks.filter(isLive).flatMap((t) => t.intervals), day.wakeAt, now));
  const breaks = mergeIntervals(clipIntervals(day.breaks, day.wakeAt, now));

  const isWorking = work.some((w) => w.end >= now - 500);
  const isOnBreak = !isWorking && breaks.some((b) => b.end >= now - 500);

  const firstWorkStarted = work.length > 0;
  const graceTotalMs = (effectiveGraceMinutes(cfg, mods) + (firstWorkStarted ? 0 : cfg.morningGraceMinutes)) * MIN;

  const lastWorkEnd = work.length > 0 ? work[work.length - 1].end : day.wakeAt;
  const uncoveredIdle = subtractIntervals([{ start: lastWorkEnd, end: now }], breaks);
  const trailingIdleMs = uncoveredIdle.reduce((s, seg) => s + (seg.end - seg.start), 0);

  let state: LiveDayStatus['state'] = 'grace';
  let graceRemainingMs = Math.max(0, graceTotalMs - trailingIdleMs);
  let currentCombo = r.currentCombo;
  let comboBreaks = r.comboBreaks;
  const breakTimestamps = [...r.breakTimestamps];

  if (isWorking) {
    state = 'working';
    graceRemainingMs = graceTotalMs;
  } else if (isOnBreak) {
    state = 'on_break';
  } else if (trailingIdleMs > graceTotalMs) {
    state = 'idle_broken';
    graceRemainingMs = 0;
    if (currentCombo > 0) {
      comboBreaks += 1;
      currentCombo = 0;
    }
    // Find when the trailing break happened
    let acc = 0;
    for (const seg of uncoveredIdle) {
      const len = seg.end - seg.start;
      if (acc + len > graceTotalMs) {
        breakTimestamps.push(seg.start + (graceTotalMs - acc));
        break;
      }
      acc += len;
    }
  }

  return {
    currentCombo,
    maxCombo: r.maxCombo,
    possibleCombo: r.possibleCombo,
    comboBreaks,
    breakTimestamps,
    previewPP: r.pp,
    previewScore: r.score,
    focusDensity: r.focusDensity,
    state,
    graceRemainingMs,
    graceTotalMs,
  };
}

/** Backwards-compatible helper. */
export function liveCombo(day: DayInput, cfg: ScoringConfig, now: number) {
  const s = liveStatus(day, cfg, now);
  return {
    currentCombo: s.currentCombo,
    maxCombo: s.maxCombo,
    possibleCombo: s.possibleCombo,
    comboBreaks: s.comboBreaks,
    previewPP: s.previewPP,
    previewScore: s.previewScore,
  };
}
