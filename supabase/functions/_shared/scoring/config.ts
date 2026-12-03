// Versioned scoring configs. A "PP rework" = add a new config (and, if needed, new
// formula code in engine.ts guarded by config values), then run scripts/recalc-pp.ts.

export interface ScoringConfig {
  version: string;
  // --- judgements (task accuracy thresholds) ---
  perfectAt: number;
  goodAt: number;
  mehAt: number;
  hitValue: { perfect: number; good: number; meh: number };
  // --- combo ---
  /** Unplanned idle gap (minutes) allowed between tasks before combo breaks. */
  graceMinutes: number;
  /** Extra idle allowance after waking up (morning routine). */
  morningGraceMinutes: number;
  /** Score multiplier = 1 + min(combo, comboScoreCap) / comboScoreDivisor */
  comboScoreDivisor: number;
  /** Combo above this value doesn't increase the score multiplier further. */
  comboScoreCap: number;
  // --- PP ---
  starBase: number;
  starExponent: number;
  /** Minutes in log2(1 + minutes / durationUnit) */
  durationUnit: number;
  speedMin: number;
  speedMax: number;
  noProofFactor: number;
  unrankedFactor: number;
  /** Planned task logged without the timer. */
  plannedNotLiveFactor: number;
  /** Sudden task logged without the timer (after the fact). */
  suddenNotLiveFactor: number;
  goalLinkedFactor: number;
  comboFactorFloor: number;
  focusFloor: number;
  focusRange: number;
  sleepMissFactor: number;
  /** Sleep goal counts as met if slept >= goal - tolerance. */
  sleepToleranceHours: number;
  fullComboBonus: number;
  // --- Mods (osu!-style Day Modifiers) ---
  modHRPP: number;
  modHRScore: number;
  modDTPP: number;
  modDTScore: number;
  modDTTimeTarget: number;
  modSDPP: number;
  modSDScore: number;
  modSDFailFactor: number;
  modNFPP: number;
  modNFScore: number;
  // --- totals ---
  topDays: number;
  weightDecay: number;
  // --- sanity caps ---
  maxAwakeHours: number;
  maxStars: number;
}

export const V1: ScoringConfig = {
  version: 'v1',
  perfectAt: 0.95,
  goodAt: 0.7,
  mehAt: 0.4,
  // Score rewards consistency: hit values are close together and combo matters strongly,
  // so an unbroken chain of imperfect tasks beats perfect tasks with long gaps.
  hitValue: { perfect: 300, good: 240, meh: 150 },
  graceMinutes: 20,
  morningGraceMinutes: 60,
  comboScoreDivisor: 5,
  comboScoreCap: 50,
  starBase: 2,
  starExponent: 1.8,
  durationUnit: 15,
  speedMin: 0.8,
  speedMax: 1.2,
  noProofFactor: 0.6,
  unrankedFactor: 0.6,
  plannedNotLiveFactor: 0.8,
  suddenNotLiveFactor: 0.5,
  goalLinkedFactor: 1.05,
  comboFactorFloor: 0.7,
  focusFloor: 0.8,
  focusRange: 0.4,
  sleepMissFactor: 0.95,
  sleepToleranceHours: 0.5,
  fullComboBonus: 1.1,
  // Mods
  modHRPP: 1.12,
  modHRScore: 1.1,
  modDTPP: 1.15,
  modDTScore: 1.12,
  modDTTimeTarget: 0.85,
  modSDPP: 1.18,
  modSDScore: 1.15,
  modSDFailFactor: 0.5,
  modNFPP: 0.85,
  modNFScore: 0.9,
  // Totals
  topDays: 100,
  weightDecay: 0.95,
  maxAwakeHours: 20,
  maxStars: 10,
};

export const CONFIGS: Record<string, ScoringConfig> = { v1: V1 };

export function getConfig(version: string): ScoringConfig {
  const c = CONFIGS[version];
  if (!c) throw new Error(`Unknown scoring version: ${version}`);
  return c;
}
