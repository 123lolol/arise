import type { DayMod, DayResult, HunterRank, Interval, Skill, SkillWeights, TaskOrigin, TaskResult } from '@scoring';

export type GoalHorizon = 'yearly' | 'monthly' | 'weekly';
export type ProofType = 'none' | 'photo' | 'before_after';

export interface UserProfile {
  id: string;
  displayName: string;
  email: string;
  country: string;
  sleepGoalHours: number;
  trustScore: number;
  role: 'player' | 'admin';
}

export interface Goal {
  id: string;
  parentId: string | null;
  horizon: GoalHorizon;
  title: string;
  notes: string;
  skillWeights: SkillWeights;
  defaultStars: number;
  defaultMinutes: number;
  defaultChunks: number;
  status: 'active' | 'completed';
}

export interface CatalogTask {
  id: string;
  slug: string;
  title: string;
  description: string;
  category: string;
  stars: number;
  estimatedMinutes: number;
  defaultChunks: number;
  skillWeights: SkillWeights;
  proofType: ProofType;
  proofInstructions: string;
}

export interface AiVerdict {
  model: string;
  starsEstimate: number;
  quality: number;
  proofAccepted: boolean;
  codeVerified: boolean;
  suspicionScore: number;
  reasoning: string;
  duplicateHashDetected: boolean;
}

export interface ProofRecord {
  kind: 'single' | 'before' | 'after';
  phash: string;
  previewDataUrl?: string;
  storagePath?: string;
}

export interface TaskSubmission {
  completion: number;
  manualMinutes?: number;
  notes: string;
  challengeCode: string;
  completedAt: number;
  proofs: ProofRecord[];
  aiVerdict: AiVerdict;
  result?: TaskResult;
}

export interface DayTask {
  id: string;
  catalogId: string | null;
  goalId: string | null;
  title: string;
  origin: TaskOrigin;
  ranked: boolean;
  stars: number;
  estimatedMinutes: number;
  chunks: number;
  completedChunks: number;
  skillWeights: SkillWeights;
  proofType: ProofType;
  proofInstructions?: string;
  status: 'pending' | 'in_progress' | 'completed' | 'skipped';
  intervals: Interval[];
  activeStart: number | null;
  submission: TaskSubmission | null;
}

export interface BreakWindow {
  id: string;
  label: string;
  start: number;
  end: number | null;
}

export interface DayMap {
  id: string;
  wakeAt: number;
  sleepAt: number | null;
  sleepHours: number | null;
  sleepGoalHours: number;
  mods: DayMod[];
  status: 'active' | 'finished';
  tasks: DayTask[];
  breaks: BreakWindow[];
  result?: DayResult;
}

export interface LeaderboardEntry {
  userId: string;
  displayName: string;
  country: string;
  totalPP: number;
  totalScore: number;
  streak: number;
  activeDays: number;
  skillPP: Record<Skill, number>;
  isCurrentUser?: boolean;
  rankPosition?: number;
  percentile?: number;
  hunterRank?: HunterRank;
}

export interface AntiCheatFlag {
  id: string;
  userId: string;
  userName: string;
  dayId?: string;
  taskId?: string;
  taskTitle: string;
  reason: string;
  severity: 'low' | 'medium' | 'high';
  suspicionScore: number;
  status: 'open' | 'dismissed' | 'penalized' | 'voided';
  createdAt: number;
  notes?: string;
}

export interface PlayerAggregate {
  totalPP: number;
  totalScore: number;
  skillPP: Record<Skill, number>;
  streak: number;
  bestStreak: number;
  activeDays: number;
  rankPosition: number;
  percentile: number;
  hunterRank: HunterRank;
}

export interface SystemToast {
  id: string;
  title: string;
  detail?: string;
  tone: 'info' | 'success' | 'warning';
}
