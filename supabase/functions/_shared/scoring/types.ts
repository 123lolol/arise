// Shared types for the ARISE scoring engine.
// Imported by: Supabase Edge Functions (Deno), desktop/web app (Vite), and PP rework script (Node).
// Keep dependency-free and "erasable" TypeScript only.

export const SKILLS = ['physical', 'mental', 'academic', 'life', 'social'] as const;
export type Skill = (typeof SKILLS)[number];
export type SkillWeights = Partial<Record<Skill, number>>;

export const DAY_MODS = ['HR', 'DT', 'SD', 'NF'] as const;
export type DayMod = (typeof DAY_MODS)[number];

export type Judgement = 'perfect' | 'good' | 'meh' | 'skipped';
export type Grade = 'SS' | 'S' | 'A' | 'B' | 'C' | 'D';
export type TaskOrigin = 'planned' | 'sudden';

/** Time interval in epoch milliseconds. */
export interface Interval {
  start: number;
  end: number;
}

/** Everything the engine needs to know about one task. Built from DB rows. */
export interface TaskInput {
  id: string;
  title?: string;
  /** Difficulty 1–10 (catalog value, AI value, or self-estimate). */
  stars: number;
  /** Expected minutes to fully complete the task. */
  estimatedMinutes: number;
  /** Number of chunks ("notes") in the task. >= 1 */
  chunks: number;
  /** Optional count of chunks tapped live even before final submission. */
  completedChunks?: number;
  /** 0–1: how much of the task was done. 0 = not done / skipped. */
  completion: number;
  /** 0.5–1: quality judged by AI (1 when not judged). */
  quality: number;
  /** True if the photo proof was accepted by the AI checks. */
  proofAccepted: boolean;
  /** True for catalog ("ranked") tasks or custom tasks promoted by an admin. */
  ranked: boolean;
  origin: TaskOrigin;
  /** Work intervals recorded with the in-app timer (server timestamps). */
  intervals: Interval[];
  /** Minutes typed manually when the timer was not used. */
  manualMinutes?: number;
  /** Time the task was completed (epoch ms) or null when not completed. */
  completedAt: number | null;
  skillWeights: SkillWeights;
  /** Linked to a yearly/monthly/weekly goal. */
  goalLinked: boolean;
}

export interface DayInput {
  wakeAt: number;
  sleepAt: number;
  /** Hours slept before this day. null when unknown. */
  sleepHours: number | null;
  sleepGoalHours: number;
  /** Planned breaks – they never break combo. */
  breaks: Interval[];
  tasks: TaskInput[];
  /** 0–1 trust score of the player (1 = fully trusted). */
  trust: number;
  /** Optional osu!-style gameplay modifiers chosen when starting the Day Map. */
  mods?: DayMod[];
}

export interface TaskResult {
  id: string;
  judgement: Judgement;
  accuracy: number;
  hits: number;
  pp: number;
  score: number;
  /** Multipliers that went into the PP, for the breakdown UI. */
  factors: Record<string, number>;
}

export interface DayResult {
  version: string;
  pp: number;
  score: number;
  accuracy: number;
  grade: Grade;
  currentCombo: number;
  maxCombo: number;
  possibleCombo: number;
  comboBreaks: number;
  breakTimestamps: number[];
  fullCombo: boolean;
  mods: DayMod[];
  focusDensity: number;
  productiveMinutes: number;
  awakeMinutes: number;
  sleepGoalMet: boolean | null;
  counts: Record<Judgement, number>;
  skillPP: Record<Skill, number>;
  factors: Record<string, number>;
  tasks: TaskResult[];
}

export interface LiveDayStatus {
  currentCombo: number;
  maxCombo: number;
  possibleCombo: number;
  comboBreaks: number;
  breakTimestamps: number[];
  previewPP: number;
  previewScore: number;
  focusDensity: number;
  state: 'working' | 'on_break' | 'grace' | 'idle_broken';
  graceRemainingMs: number;
  graceTotalMs: number;
}
