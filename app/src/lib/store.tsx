import React, { useEffect, useMemo, useState } from 'react';
import {
  ACTIVE_VERSION,
  SKILLS,
  V1,
  computeDay,
  hunterRank,
  sanitizeMods,
  weightedTotal,
  type DayMod,
  type DayResult,
  type ScoringConfig,
  type Skill,
} from '@scoring';
import {
  AriseContext,
  dayMapToInput,
  type AddTaskPayload,
  type AriseContextValue,
  type SubmitTaskPayload,
} from './context';
import {
  DEFAULT_PROFILE,
  INITIAL_CATALOG,
  INITIAL_FLAGS,
  INITIAL_GOALS,
  MOCK_LEADERBOARD_PLAYERS,
  createInitialHistory,
} from './seedData';
import { playDayClear, playHitClap, playMapStart } from './sfx';
import { isSupabaseConfigured, supabase } from './supabase';
import type {
  AiVerdict,
  AntiCheatFlag,
  CatalogTask,
  DayMap,
  DayTask,
  Goal,
  GoalHorizon,
  LeaderboardEntry,
  PlayerAggregate,
  SystemToast,
  UserProfile,
} from './types';

const STORAGE_KEY = 'arise_local_state_v2';

interface PersistedState {
  profile: UserProfile;
  goals: Goal[];
  catalog: CatalogTask[];
  activeDay: DayMap | null;
  history: DayMap[];
  flags: AntiCheatFlag[];
  /** Maps perceptual hash -> taskId that originally uploaded it (prevents false self-duplicate on re-submit). */
  seenHashes: Record<string, string>;
  lastFinishedDayId: string | null;
  soundEnabled: boolean;
}

function uid(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`;
}

function loadInitialState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PersistedState;
      if (parsed && parsed.profile && Array.isArray(parsed.catalog)) {
        return {
          ...parsed,
          soundEnabled: parsed.soundEnabled ?? true,
          seenHashes:
            parsed.seenHashes && !Array.isArray(parsed.seenHashes) ? parsed.seenHashes : {},
        };
      }
    }
  } catch {
    // ignore corrupt storage
  }
  return {
    profile: DEFAULT_PROFILE,
    goals: INITIAL_GOALS,
    catalog: INITIAL_CATALOG,
    activeDay: null,
    history: createInitialHistory(),
    flags: INITIAL_FLAGS,
    seenHashes: {},
    lastFinishedDayId: null,
    soundEnabled: true,
  };
}

export function AriseProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<PersistedState>(loadInitialState);
  const [mode, setMode] = useState<'local' | 'supabase'>('local');
  const [authenticated, setAuthenticated] = useState<boolean>(() => localStorage.getItem('arise_entered') === '1');
  const [authLoading, setAuthLoading] = useState<boolean>(isSupabaseConfigured);
  const [todayNum] = useState<number>(() => Math.floor(Date.now() / 86_400_000));
  const [toasts, setToasts] = useState<SystemToast[]>([]);

  function pushToast(title: string, detail?: string, tone: SystemToast['tone'] = 'info') {
    const id = uid('toast');
    setToasts([{ id, title, detail, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2600);
  }

  function dismissToast(id: string) {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }

  function toggleSound() {
    setState((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }));
  }

  useEffect(() => {
    try {
      const slim: PersistedState = {
        ...state,
        history: state.history.map((d) => ({
          ...d,
          tasks: d.tasks.map((t) =>
            t.submission
              ? {
                  ...t,
                  submission: {
                    ...t.submission,
                    proofs: t.submission.proofs.map(({ previewDataUrl: _drop, ...rest }) => rest),
                  },
                }
              : t,
          ),
        })),
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(slim));
    } catch {
      // storage quota fallback
    }
  }, [state]);

  useEffect(() => {
    if (!supabase) return;
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      if (data.session?.user) {
        setMode('supabase');
        setAuthenticated(true);
        syncFromSupabase(data.session.user.id, data.session.user.email ?? '');
      }
      setAuthLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        setMode('supabase');
        setAuthenticated(true);
        syncFromSupabase(session.user.id, session.user.email ?? '');
      }
    });
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  async function syncFromSupabase(userId: string, email: string) {
    if (!supabase) return;
    const [{ data: prof }, { data: cat }, { data: gls }] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', userId).single(),
      supabase.from('task_catalog').select('*').eq('is_active', true).order('stars', { ascending: true }),
      supabase.from('goals').select('*').eq('user_id', userId).order('created_at', { ascending: true }),
    ]);

    setState((prev) => ({
      ...prev,
      profile: prof
        ? {
            id: prof.id,
            displayName: prof.display_name,
            email,
            country: prof.country,
            sleepGoalHours: Number(prof.sleep_goal_hours),
            trustScore: Number(prof.trust_score),
            role: prof.role,
          }
        : prev.profile,
      catalog:
        cat && cat.length > 0
          ? cat.map((c) => ({
              id: c.id,
              slug: c.slug,
              title: c.title,
              description: c.description,
              category: c.category,
              stars: Number(c.stars),
              estimatedMinutes: c.estimated_minutes,
              defaultChunks: c.default_chunks,
              skillWeights: c.skill_weights,
              proofType: c.proof_type,
              proofInstructions: c.proof_instructions,
            }))
          : prev.catalog,
      goals: gls
        ? gls.map((g) => ({
            id: g.id,
            parentId: g.parent_id,
            horizon: g.horizon as GoalHorizon,
            title: g.title,
            notes: g.notes,
            skillWeights: g.skill_weights,
            defaultStars: Number(g.default_stars),
            defaultMinutes: g.default_minutes,
            defaultChunks: g.default_chunks,
            status: g.status === 'completed' ? 'completed' : 'active',
          }))
        : prev.goals,
    }));
  }

  const { playerStats, leaderboard } = useMemo(() => {
    const finished = state.history.filter((d) => d.status === 'finished' && d.result);
    const totalPP = weightedTotal(
      finished.map((d) => d.result!.pp),
      V1,
    );
    const totalScore = Math.round(finished.reduce((s, d) => s + d.result!.score, 0));
    const skillPP = Object.fromEntries(
      SKILLS.map((sk) => [
        sk,
        weightedTotal(
          finished.map((d) => d.result!.skillPP[sk] ?? 0),
          V1,
        ),
      ]),
    ) as Record<Skill, number>;

    const dates = Array.from(new Set(finished.map((d) => new Date(d.wakeAt).toISOString().slice(0, 10)))).sort();
    let bestStreak = 0;
    let run = 0;
    let prevDay: number | null = null;
    for (const iso of dates) {
      const n = Math.floor(Date.parse(iso + 'T00:00:00Z') / 86_400_000);
      run = prevDay != null && n === prevDay + 1 ? run + 1 : 1;
      bestStreak = Math.max(bestStreak, run);
      prevDay = n;
    }
    const streak = prevDay != null && todayNum - prevDay <= 1 ? run : 0;

    const me: LeaderboardEntry = {
      userId: state.profile.id,
      displayName: state.profile.displayName,
      country: state.profile.country,
      totalPP,
      totalScore,
      streak,
      activeDays: finished.length,
      skillPP,
      isCurrentUser: true,
    };

    const combined = [...MOCK_LEADERBOARD_PLAYERS, me].sort((a, b) => b.totalPP - a.totalPP);
    const n = combined.length;
    const rankedList = combined.map((entry, idx) => {
      const pos = idx + 1;
      const pct = n <= 1 ? 1 : (n - pos) / (n - 1);
      return {
        ...entry,
        rankPosition: pos,
        percentile: Math.round(pct * 10000) / 10000,
        hunterRank: hunterRank(pct, pos),
      };
    });

    const myEntry = rankedList.find((e) => e.isCurrentUser)!;
    const stats: PlayerAggregate = {
      totalPP,
      totalScore,
      skillPP,
      streak,
      bestStreak,
      activeDays: finished.length,
      rankPosition: myEntry.rankPosition!,
      percentile: myEntry.percentile!,
      hunterRank: myEntry.hunterRank!,
    };

    return { playerStats: stats, leaderboard: rankedList };
  }, [state.history, state.profile, todayNum]);

  const lastFinishedDay = useMemo(() => {
    if (!state.lastFinishedDayId) return state.history[0] ?? null;
    return state.history.find((d) => d.id === state.lastFinishedDayId) ?? state.history[0] ?? null;
  }, [state.history, state.lastFinishedDayId]);

  function enterLocalMode(displayName?: string) {
    setMode('local');
    setAuthenticated(true);
    localStorage.setItem('arise_entered', '1');
    if (displayName?.trim()) {
      setState((p) => ({ ...p, profile: { ...p.profile, displayName: displayName.trim() } }));
    }
  }

  async function signInSupabase(email: string, password: string): Promise<string | null> {
    if (!supabase) return 'Supabase is not configured (.env missing). Use Local Mode.';
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return error ? error.message : null;
  }

  async function signUpSupabase(email: string, password: string, displayName: string): Promise<string | null> {
    if (!supabase) return 'Supabase is not configured (.env missing). Use Local Mode.';
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { display_name: displayName } },
    });
    return error ? error.message : null;
  }

  async function signOut() {
    if (supabase && mode === 'supabase') await supabase.auth.signOut();
    localStorage.removeItem('arise_entered');
    setAuthenticated(false);
  }

  function updateProfile(patch: Partial<Pick<UserProfile, 'displayName' | 'sleepGoalHours' | 'country'>>) {
    setState((prev) => ({ ...prev, profile: { ...prev.profile, ...patch } }));
    pushToast('Profile saved', 'Updated your hunter preferences.', 'success');
    if (supabase && mode === 'supabase') {
      supabase
        .from('profiles')
        .update({
          display_name: patch.displayName,
          sleep_goal_hours: patch.sleepGoalHours,
          country: patch.country,
        })
        .eq('id', state.profile.id)
        .then(() => {});
    }
  }

  function addGoal(goal: Omit<Goal, 'id' | 'status'>) {
    const item: Goal = { ...goal, id: uid('goal'), status: 'active' };
    setState((prev) => ({ ...prev, goals: [...prev.goals, item] }));
    pushToast('Goal added', `${goal.horizon.charAt(0).toUpperCase() + goal.horizon.slice(1)} target queued.`, 'success');
    if (supabase && mode === 'supabase') {
      supabase
        .from('goals')
        .insert({
          user_id: state.profile.id,
          parent_id: goal.parentId,
          horizon: goal.horizon,
          title: goal.title,
          notes: goal.notes,
          skill_weights: goal.skillWeights,
          default_stars: goal.defaultStars,
          default_minutes: goal.defaultMinutes,
          default_chunks: goal.defaultChunks,
        })
        .then(() => {});
    }
  }

  function toggleGoalStatus(goalId: string) {
    setState((prev) => ({
      ...prev,
      goals: prev.goals.map((g) => (g.id === goalId ? { ...g, status: g.status === 'active' ? 'completed' : 'active' } : g)),
    }));
  }

  function deleteGoal(goalId: string) {
    setState((prev) => ({ ...prev, goals: prev.goals.filter((g) => g.id !== goalId) }));
  }

  async function startDay(sleepHours: number | null, initialTasks: AddTaskPayload[], mods: DayMod[] = []) {
    const now = Date.now();
    const cleanMods = sanitizeMods(mods);
    const tasks: DayTask[] = initialTasks.map((t) => ({
      id: uid('task'),
      catalogId: t.catalogId ?? null,
      goalId: t.goalId ?? null,
      title: t.title,
      origin: t.origin,
      ranked: t.ranked,
      stars: t.stars,
      estimatedMinutes: t.estimatedMinutes,
      chunks: t.chunks,
      completedChunks: 0,
      skillWeights: t.skillWeights,
      proofType: t.proofType,
      proofInstructions: t.proofInstructions,
      status: 'pending',
      intervals: [],
      activeStart: null,
      submission: null,
    }));

    const day: DayMap = {
      id: uid('day'),
      wakeAt: now,
      sleepAt: null,
      sleepHours,
      sleepGoalHours: state.profile.sleepGoalHours,
      mods: cleanMods,
      status: 'active',
      tasks,
      breaks: [],
    };
    playMapStart(state.soundEnabled);
    setState((prev) => ({ ...prev, activeDay: day }));
    pushToast(
      'Day Map started',
      `${tasks.length} tasks locked${cleanMods.length ? ` with +${cleanMods.join('')}` : ''}. Start your first timer before morning grace ends.`,
      'info',
    );
  }

  function addTaskToActiveDay(t: AddTaskPayload) {
    setState((prev) => {
      if (!prev.activeDay) return prev;
      const item: DayTask = {
        id: uid('task'),
        catalogId: t.catalogId ?? null,
        goalId: t.goalId ?? null,
        title: t.title,
        origin: t.origin,
        ranked: t.ranked,
        stars: t.stars,
        estimatedMinutes: t.estimatedMinutes,
        chunks: t.chunks,
        completedChunks: 0,
        skillWeights: t.skillWeights,
        proofType: t.proofType,
        proofInstructions: t.proofInstructions,
        status: 'pending',
        intervals: [],
        activeStart: null,
        submission: null,
      };
      return { ...prev, activeDay: { ...prev.activeDay, tasks: [...prev.activeDay.tasks, item] } };
    });
    pushToast('Task added to map', t.title, 'info');
  }

  function removeTaskFromActiveDay(taskId: string) {
    setState((prev) => {
      if (!prev.activeDay) return prev;
      return {
        ...prev,
        activeDay: { ...prev.activeDay, tasks: prev.activeDay.tasks.filter((t) => t.id !== taskId) },
      };
    });
  }

  function toggleTaskTimer(taskId: string) {
    const now = Date.now();
    setState((prev) => {
      if (!prev.activeDay) return prev;
      const closedBreaks = prev.activeDay.breaks.map((b) => (b.end == null ? { ...b, end: now } : b));
      const tasks = prev.activeDay.tasks.map((t) => {
        if (t.id === taskId) {
          if (t.activeStart != null) {
            return {
              ...t,
              activeStart: null,
              intervals: [...t.intervals, { start: t.activeStart, end: now }],
              status: t.submission ? t.status : ('pending' as const),
            };
          }
          return { ...t, activeStart: now, status: 'in_progress' as const };
        }
        if (t.activeStart != null) {
          return {
            ...t,
            activeStart: null,
            intervals: [...t.intervals, { start: t.activeStart, end: now }],
            status: t.submission ? t.status : ('pending' as const),
          };
        }
        return t;
      });
      return { ...prev, activeDay: { ...prev.activeDay, breaks: closedBreaks, tasks } };
    });
  }

  function tapTaskChunk(taskId: string, chunkCount: number) {
    const now = Date.now();
    playHitClap(state.soundEnabled, chunkCount);
    setState((prev) => {
      if (!prev.activeDay) return prev;
      const closedBreaks = prev.activeDay.breaks.map((b) => (b.end == null ? { ...b, end: now } : b));
      const tasks = prev.activeDay.tasks.map((t) => {
        if (t.id !== taskId) return t;
        const clamped = Math.max(0, Math.min(t.chunks, chunkCount));
        // Ensure a tiny interval exists if the user taps a chunk directly so live combo counts it
        const needsInstantInterval = t.activeStart == null && t.intervals.length === 0 && clamped > 0;
        return {
          ...t,
          completedChunks: clamped,
          intervals: needsInstantInterval ? [{ start: now - 60_000, end: now }] : t.intervals,
        };
      });
      return { ...prev, activeDay: { ...prev.activeDay, breaks: closedBreaks, tasks } };
    });
  }

  function startBreak(label = 'Planned Break') {
    const now = Date.now();
    setState((prev) => {
      if (!prev.activeDay) return prev;
      if (prev.activeDay.breaks.some((b) => b.end == null)) return prev;
      const tasks = prev.activeDay.tasks.map((t) =>
        t.activeStart != null
          ? { ...t, activeStart: null, intervals: [...t.intervals, { start: t.activeStart, end: now }], status: 'pending' as const }
          : t,
      );
      return {
        ...prev,
        activeDay: {
          ...prev.activeDay,
          tasks,
          breaks: [...prev.activeDay.breaks, { id: uid('brk'), label, start: now, end: null }],
        },
      };
    });
    pushToast('Break section active', 'Procrastination timer paused until you resume.', 'info');
  }

  function endBreak() {
    const now = Date.now();
    setState((prev) => {
      if (!prev.activeDay) return prev;
      return {
        ...prev,
        activeDay: {
          ...prev.activeDay,
          breaks: prev.activeDay.breaks.map((b) => (b.end == null ? { ...b, end: now } : b)),
        },
      };
    });
  }

  async function submitTask(payload: SubmitTaskPayload): Promise<{ verdict: AiVerdict; dayPreview: DayResult }> {
    const now = Date.now();
    const active = state.activeDay;
    if (!active) throw new Error('No active day map');
    const task = active.tasks.find((t) => t.id === payload.taskId);
    if (!task) throw new Error('Task not found');

    // Duplicate hash check: only flag if the hash belongs to a DIFFERENT task submission!
    const hashes = payload.proofs.map((p) => p.phash).filter(Boolean);
    const duplicateHashDetected = hashes.some(
      (h) => state.seenHashes[h] !== undefined && state.seenHashes[h] !== task.id,
    );

    const hasProof = payload.proofs.length > 0;
    const neededBeforeAfter = task.proofType === 'before_after';
    const hasBoth =
      payload.proofs.some((p) => p.kind === 'before') && payload.proofs.some((p) => p.kind === 'after');
    const proofMatchesRequirement =
      task.proofType === 'none' ? true : neededBeforeAfter ? hasBoth : hasProof;

    const quality = duplicateHashDetected
      ? 0.5
      : proofMatchesRequirement
        ? Number((0.95 + Math.random() * 0.04).toFixed(2))
        : hasProof
          ? 0.84
          : 0.78;

    const suspicionScore = duplicateHashDetected ? 0.96 : !hasProof && task.stars >= 6 ? 0.42 : 0.05;
    const proofAccepted = !duplicateHashDetected && proofMatchesRequirement && (hasProof || task.proofType === 'none');

    const verdict: AiVerdict = {
      model: mode === 'supabase' ? 'gemini-2.5-flash' : 'local-arbiter',
      starsEstimate: task.ranked ? task.stars : Math.min(8.5, Math.max(1.5, Number(task.stars))),
      quality,
      proofAccepted,
      codeVerified: hasProof && !duplicateHashDetected,
      suspicionScore,
      duplicateHashDetected,
      reasoning: duplicateHashDetected
        ? 'Duplicate photo hash matched an earlier task submission. Sent to the admin flag queue.'
        : proofAccepted
          ? `Verified ${payload.proofs.length || 'honor'} proof${payload.challengeCode ? ` with code ${payload.challengeCode}` : ''}.`
          : hasProof
            ? `Partial proof uploaded (${task.proofType} expected). Awarded partial proof multiplier.`
            : 'Logged without photo proof (0.6× verification multiplier).',
    };

    const updatedTasks = active.tasks.map((t) => {
      if (t.id !== task.id) return t;
      const intervals = t.activeStart != null ? [...t.intervals, { start: t.activeStart, end: now }] : t.intervals;
      return {
        ...t,
        activeStart: null,
        intervals,
        completedChunks: Math.round(payload.completion * t.chunks),
        status: payload.completion >= 0.4 ? ('completed' as const) : ('skipped' as const),
        submission: {
          completion: payload.completion,
          manualMinutes: payload.manualMinutes,
          notes: payload.notes,
          challengeCode: payload.challengeCode,
          completedAt: now,
          proofs: payload.proofs.map(({ blob: _b, ...rest }) => rest),
          aiVerdict: verdict,
        },
      };
    });

    const nextDay: DayMap = { ...active, tasks: updatedTasks };
    const dayPreview = computeDay(dayMapToInput(nextDay, state.profile.trustScore, now), V1);

    nextDay.tasks = nextDay.tasks.map((t) =>
      t.submission ? { ...t, submission: { ...t.submission, result: dayPreview.tasks.find((r) => r.id === t.id) } } : t,
    );

    const newFlags: AntiCheatFlag[] =
      duplicateHashDetected || suspicionScore >= 0.7
        ? [
            {
              id: uid('flag'),
              userId: state.profile.id,
              userName: state.profile.displayName,
              dayId: active.id,
              taskId: task.id,
              taskTitle: task.title,
              reason: duplicateHashDetected ? 'Duplicate proof photo hash reused' : 'High AI suspicion score',
              severity: duplicateHashDetected ? 'high' : 'medium',
              suspicionScore,
              status: 'open',
              createdAt: now,
              notes: verdict.reasoning,
            },
          ]
        : [];

    playHitClap(state.soundEnabled, dayPreview.currentCombo);

    setState((prev) => {
      const nextHashes = { ...prev.seenHashes };
      for (const h of hashes) {
        if (!nextHashes[h]) nextHashes[h] = task.id;
      }
      return {
        ...prev,
        activeDay: nextDay,
        seenHashes: nextHashes,
        flags: [...newFlags, ...prev.flags],
      };
    });

    return { verdict, dayPreview };
  }

  async function finishDay(): Promise<DayMap | null> {
    if (!state.activeDay) return null;
    const now = Date.now();
    const closed: DayMap = {
      ...state.activeDay,
      sleepAt: now,
      status: 'finished',
      breaks: state.activeDay.breaks.map((b) => (b.end == null ? { ...b, end: now } : b)),
      tasks: state.activeDay.tasks.map((t) =>
        t.activeStart != null
          ? { ...t, activeStart: null, intervals: [...t.intervals, { start: t.activeStart, end: now }] }
          : t,
      ),
    };
    const result = computeDay(dayMapToInput(closed, state.profile.trustScore, now), V1);
    closed.result = result;
    closed.tasks = closed.tasks.map((t) =>
      t.submission ? { ...t, submission: { ...t.submission, result: result.tasks.find((r) => r.id === t.id) } } : t,
    );

    playDayClear(state.soundEnabled, result.grade);

    setState((prev) => ({
      ...prev,
      activeDay: null,
      history: [closed, ...prev.history],
      lastFinishedDayId: closed.id,
    }));
    pushToast(
      `Day cleared — Grade ${result.grade}`,
      `+${result.pp.toFixed(1)} PP and +${result.score.toLocaleString()} score recorded.`,
      'success',
    );
    return closed;
  }

  function setLastFinishedDayId(id: string | null) {
    setState((prev) => ({ ...prev, lastFinishedDayId: id }));
  }

  function resolveFlag(flagId: string, decision: 'dismissed' | 'penalized' | 'voided', notes?: string) {
    setState((prev) => {
      const targetFlag = prev.flags.find((f) => f.id === flagId);
      let nextTrust = prev.profile.trustScore;
      if (targetFlag && targetFlag.userId === prev.profile.id) {
        if (decision === 'penalized') nextTrust = Math.max(0, Number((nextTrust - 0.15).toFixed(2)));
        if (decision === 'voided') nextTrust = Math.max(0, Number((nextTrust - 0.3).toFixed(2)));
      }

      const voidTaskInDay = (day: DayMap): DayMap => {
        if (decision !== 'voided' || !targetFlag?.taskId) return day;
        if (!day.tasks.some((t) => t.id === targetFlag.taskId)) return day;
        const nextTasks = day.tasks.map((t) =>
          t.id === targetFlag.taskId && t.submission
            ? { ...t, completedChunks: 0, status: 'skipped' as const, submission: { ...t.submission, completion: 0 } }
            : t,
        );
        const recomputed = computeDay(
          dayMapToInput({ ...day, tasks: nextTasks }, nextTrust, day.sleepAt ?? Date.now()),
          V1,
        );
        return {
          ...day,
          tasks: nextTasks.map((t) =>
            t.submission
              ? { ...t, submission: { ...t.submission, result: recomputed.tasks.find((r) => r.id === t.id) } }
              : t,
          ),
          result: day.status === 'finished' ? recomputed : day.result,
        };
      };

      return {
        ...prev,
        profile: { ...prev.profile, trustScore: nextTrust },
        activeDay: prev.activeDay ? voidTaskInDay(prev.activeDay) : null,
        history: prev.history.map(voidTaskInDay),
        flags: prev.flags.map((f) => (f.id === flagId ? { ...f, status: decision, notes: notes ?? f.notes } : f)),
      };
    });
    pushToast('Flag resolved', `Marked as ${decision}.`, decision === 'dismissed' ? 'info' : 'warning');
  }

  function addCatalogTask(task: Omit<CatalogTask, 'id'>) {
    const item: CatalogTask = { ...task, id: uid('cat') };
    setState((prev) => ({ ...prev, catalog: [item, ...prev.catalog] }));
    pushToast('Promoted to Ranked Catalog', task.title, 'success');
  }

  function simulateRework(override: Partial<ScoringConfig>) {
    const simCfg: ScoringConfig = { ...V1, ...override, version: 'sim-v2' };
    const finished = state.history.filter((d) => d.status === 'finished');
    const dayDiffs = finished.map((d) => {
      const input = dayMapToInput(d, state.profile.trustScore, d.sleepAt ?? Date.now());
      const oldRes = computeDay(input, V1);
      const newRes = computeDay(input, simCfg);
      return {
        dayId: d.id,
        date: new Date(d.wakeAt).toLocaleDateString(),
        oldPP: oldRes.pp,
        newPP: newRes.pp,
        oldScore: oldRes.score,
        newScore: newRes.score,
      };
    });
    const oldPP = weightedTotal(dayDiffs.map((d) => d.oldPP), V1);
    const newPP = weightedTotal(dayDiffs.map((d) => d.newPP), simCfg);
    return { oldPP, newPP, dayDiffs };
  }

  function resetDemoData() {
    localStorage.removeItem(STORAGE_KEY);
    setState({
      profile: DEFAULT_PROFILE,
      goals: INITIAL_GOALS,
      catalog: INITIAL_CATALOG,
      activeDay: null,
      history: createInitialHistory(),
      flags: INITIAL_FLAGS,
      seenHashes: {},
      lastFinishedDayId: null,
      soundEnabled: true,
    });
    pushToast('Demo data reset', 'Restored starter catalog, goals, and 4-day history.', 'info');
  }

  const value: AriseContextValue = {
    mode,
    authenticated,
    authLoading,
    soundEnabled: state.soundEnabled,
    toasts,
    profile: state.profile,
    goals: state.goals,
    catalog: state.catalog,
    activeDay: state.activeDay,
    history: state.history,
    flags: state.flags,
    leaderboard,
    playerStats,
    lastFinishedDay,
    activeConfig: { ...V1, version: ACTIVE_VERSION },
    toggleSound,
    dismissToast,
    enterLocalMode,
    signInSupabase,
    signUpSupabase,
    signOut,
    updateProfile,
    addGoal,
    toggleGoalStatus,
    deleteGoal,
    startDay,
    addTaskToActiveDay,
    removeTaskFromActiveDay,
    toggleTaskTimer,
    tapTaskChunk,
    startBreak,
    endBreak,
    submitTask,
    finishDay,
    setLastFinishedDayId,
    resolveFlag,
    addCatalogTask,
    simulateRework,
    resetDemoData,
  };

  return <AriseContext.Provider value={value}>{children}</AriseContext.Provider>;
}
