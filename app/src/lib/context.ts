import { createContext, useContext } from 'react';
import type { DayInput, DayMod, DayResult, ScoringConfig, SkillWeights, TaskOrigin } from '@scoring';
import type {
  AiVerdict,
  AntiCheatFlag,
  CatalogTask,
  DayMap,
  Goal,
  LeaderboardEntry,
  PlayerAggregate,
  ProofRecord,
  ProofType,
  SystemToast,
  UserProfile,
} from './types';

export function dayMapToInput(day: DayMap, trust: number, now = Date.now()): DayInput {
  const sleepAt = day.sleepAt ?? now;
  return {
    wakeAt: day.wakeAt,
    sleepAt,
    sleepHours: day.sleepHours,
    sleepGoalHours: day.sleepGoalHours,
    mods: day.mods ?? [],
    breaks: day.breaks.map((b) => ({ start: b.start, end: b.end ?? sleepAt })),
    tasks: day.tasks.map((t) => {
      const intervals = [...t.intervals];
      if (t.activeStart != null && sleepAt > t.activeStart) {
        intervals.push({ start: t.activeStart, end: sleepAt });
      }
      return {
        id: t.id,
        title: t.title,
        stars: t.submission ? (!t.ranked ? t.submission.aiVerdict.starsEstimate : t.stars) : t.stars,
        estimatedMinutes: t.estimatedMinutes,
        chunks: t.chunks,
        completedChunks: t.completedChunks ?? 0,
        completion: t.submission?.completion ?? 0,
        quality: t.submission?.aiVerdict.quality ?? 1,
        proofAccepted: t.submission?.aiVerdict.proofAccepted ?? false,
        ranked: t.ranked,
        origin: t.origin,
        intervals,
        manualMinutes: t.submission?.manualMinutes,
        completedAt: t.submission?.completedAt ?? null,
        skillWeights: t.skillWeights,
        goalLinked: Boolean(t.goalId),
      };
    }),
    trust,
  };
}

export interface AddTaskPayload {
  title: string;
  origin: TaskOrigin;
  ranked: boolean;
  catalogId?: string | null;
  goalId?: string | null;
  stars: number;
  estimatedMinutes: number;
  chunks: number;
  skillWeights: SkillWeights;
  proofType: ProofType;
  proofInstructions?: string;
}

export interface SubmitTaskPayload {
  taskId: string;
  completion: number;
  manualMinutes?: number;
  notes: string;
  challengeCode: string;
  proofs: Array<ProofRecord & { blob?: Blob }>;
}

export interface AriseContextValue {
  mode: 'local' | 'supabase';
  authenticated: boolean;
  authLoading: boolean;
  soundEnabled: boolean;
  toasts: SystemToast[];
  profile: UserProfile;
  goals: Goal[];
  catalog: CatalogTask[];
  activeDay: DayMap | null;
  history: DayMap[];
  flags: AntiCheatFlag[];
  leaderboard: LeaderboardEntry[];
  playerStats: PlayerAggregate;
  lastFinishedDay: DayMap | null;
  activeConfig: ScoringConfig;

  // Preferences & notifications
  toggleSound: () => void;
  dismissToast: (id: string) => void;

  // Auth / mode actions
  enterLocalMode: (displayName?: string) => void;
  signInSupabase: (email: string, password: string) => Promise<string | null>;
  signUpSupabase: (email: string, password: string, displayName: string) => Promise<string | null>;
  signOut: () => Promise<void>;
  updateProfile: (patch: Partial<Pick<UserProfile, 'displayName' | 'sleepGoalHours' | 'country'>>) => void;

  // Goal planner
  addGoal: (goal: Omit<Goal, 'id' | 'status'>) => void;
  toggleGoalStatus: (goalId: string) => void;
  deleteGoal: (goalId: string) => void;

  // Day map lifecycle
  startDay: (sleepHours: number | null, initialTasks: AddTaskPayload[], mods?: DayMod[]) => Promise<void>;
  addTaskToActiveDay: (task: AddTaskPayload) => void;
  removeTaskFromActiveDay: (taskId: string) => void;
  toggleTaskTimer: (taskId: string) => void;
  tapTaskChunk: (taskId: string, chunkCount: number) => void;
  startBreak: (label?: string) => void;
  endBreak: () => void;
  submitTask: (payload: SubmitTaskPayload) => Promise<{ verdict: AiVerdict; dayPreview: DayResult }>;
  finishDay: () => Promise<DayMap | null>;
  setLastFinishedDayId: (id: string | null) => void;

  // Admin & rework
  resolveFlag: (flagId: string, decision: 'dismissed' | 'penalized' | 'voided', notes?: string) => void;
  addCatalogTask: (task: Omit<CatalogTask, 'id'>) => void;
  simulateRework: (override: Partial<ScoringConfig>) => {
    oldPP: number;
    newPP: number;
    dayDiffs: Array<{ dayId: string; date: string; oldPP: number; newPP: number; oldScore: number; newScore: number }>;
  };
  resetDemoData: () => void;
}

export const AriseContext = createContext<AriseContextValue | null>(null);

export function useArise(): AriseContextValue {
  const ctx = useContext(AriseContext);
  if (!ctx) throw new Error('useArise must be used inside AriseProvider');
  return ctx;
}
