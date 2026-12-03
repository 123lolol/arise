import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  CheckCircle2,
  Clock,
  Coffee,
  Moon,
  Pause,
  Play,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  DAY_MODS,
  SKILLS,
  V1,
  computeDay,
  liveStatus,
  sanitizeMods,
  type DayMod,
  type Skill,
  type SkillWeights,
} from '@scoring';
import { DayTimelineTrack } from '../components/DayTimelineTrack';
import { JudgementPill, ModBadges, StarPill } from '../components/RankBadge';
import { TaskCompletionModal } from '../components/TaskCompletionModal';
import { starAccentColor } from '../lib/colors';
import { dayMapToInput, useArise, type AddTaskPayload } from '../lib/context';
import type { DayTask, ProofType } from '../lib/types';

function formatClock(ms: number) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const MOD_DESCRIPTIONS: Record<DayMod, { title: string; mult: string; summary: string }> = {
  HR: { title: 'Hard Rock', mult: '1.12× PP', summary: '10m idle grace, 98% Perfect threshold' },
  DT: { title: 'Double Time', mult: '1.15× PP', summary: 'Beat 85% of estimated task duration' },
  SD: { title: 'Sudden Death', mult: '1.18× PP', summary: 'Hold Full Combo or lose 50% Day PP' },
  NF: { title: 'No Fail', mult: '0.85× PP', summary: '40m grace, no short-sleep penalty' },
};

export function TodayPage() {
  const navigate = useNavigate();
  const {
    profile,
    goals,
    catalog,
    activeDay,
    startDay,
    addTaskToActiveDay,
    removeTaskFromActiveDay,
    toggleTaskTimer,
    tapTaskChunk,
    startBreak,
    endBreak,
    finishDay,
  } = useArise();

  // Wake-up / Song Select state
  const [sleepHours, setSleepHours] = useState<number>(profile.sleepGoalHours);
  const [selectedMods, setSelectedMods] = useState<DayMod[]>([]);
  const [skillFilter, setSkillFilter] = useState<'all' | Skill>('all');
  const [draftTasks, setDraftTasks] = useState<AddTaskPayload[]>([]);
  const [showCustomBuilder, setShowCustomBuilder] = useState(false);

  // Custom task fields
  const [customTitle, setCustomTitle] = useState('');
  const [customStars, setCustomStars] = useState(3.5);
  const [customMinutes, setCustomMinutes] = useState(30);
  const [customChunks, setCustomChunks] = useState(2);
  const [customSkill, setCustomSkill] = useState<Skill>('academic');
  const [customProof, setCustomProof] = useState<ProofType>('photo');

  // Active day state
  const [submittingTaskId, setSubmittingTaskId] = useState<string | null>(null);
  const [showSuddenForm, setShowSuddenForm] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!activeDay) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [activeDay]);

  const weeklyGoals = useMemo(() => goals.filter((g) => g.horizon === 'weekly' && g.status === 'active'), [goals]);

  const filteredCatalog = useMemo(() => {
    if (skillFilter === 'all') return catalog;
    return catalog.filter((c) => (c.skillWeights[skillFilter] ?? 0) > 0);
  }, [catalog, skillFilter]);

  function toggleMod(mod: DayMod) {
    setSelectedMods((prev) => {
      const next = prev.includes(mod) ? prev.filter((m) => m !== mod) : [...prev, mod];
      // If user explicitly clicked NF, drop HR/SD; if user clicked HR or SD while NF was on, drop NF
      if (mod === 'NF' && next.includes('NF')) return next.filter((m) => m !== 'HR' && m !== 'SD');
      if ((mod === 'HR' || mod === 'SD') && next.includes(mod)) return next.filter((m) => m !== 'NF');
      return sanitizeMods(next);
    });
  }

  function loadWeeklyPlan() {
    const items: AddTaskPayload[] = weeklyGoals.map((g) => {
      const catMatch = catalog.find((c) => c.title.toLowerCase() === g.title.toLowerCase());
      return {
        title: g.title,
        origin: 'planned',
        ranked: Boolean(catMatch),
        catalogId: catMatch?.id ?? null,
        goalId: g.id,
        stars: catMatch?.stars ?? g.defaultStars,
        estimatedMinutes: catMatch?.estimatedMinutes ?? g.defaultMinutes,
        chunks: catMatch?.defaultChunks ?? g.defaultChunks,
        skillWeights: catMatch?.skillWeights ?? g.skillWeights,
        proofType: catMatch?.proofType ?? 'photo',
        proofInstructions: catMatch?.proofInstructions,
      };
    });
    setDraftTasks((prev) => {
      const titles = new Set(prev.map((p) => p.title));
      return [...prev, ...items.filter((i) => !titles.has(i.title))];
    });
  }

  function addCatalogToDraft(catId: string) {
    const cat = catalog.find((c) => c.id === catId);
    if (!cat) return;
    setDraftTasks((prev) => [
      ...prev,
      {
        title: cat.title,
        origin: 'planned',
        ranked: true,
        catalogId: cat.id,
        stars: cat.stars,
        estimatedMinutes: cat.estimatedMinutes,
        chunks: cat.defaultChunks,
        skillWeights: cat.skillWeights,
        proofType: cat.proofType,
        proofInstructions: cat.proofInstructions,
      },
    ]);
  }

  function addCustomTask(asSudden: boolean) {
    if (!customTitle.trim()) return;
    const weights: SkillWeights = { [customSkill]: 1 };
    const payload: AddTaskPayload = {
      title: customTitle.trim(),
      origin: asSudden ? 'sudden' : 'planned',
      ranked: false,
      stars: customStars,
      estimatedMinutes: customMinutes,
      chunks: customChunks,
      skillWeights: weights,
      proofType: customProof,
    };
    if (asSudden) {
      addTaskToActiveDay(payload);
      setShowSuddenForm(false);
    } else {
      setDraftTasks((prev) => [...prev, payload]);
    }
    setCustomTitle('');
  }

  // Estimate potential Full-Combo PP for the drafted Day Map!
  const draftEstimatePP = useMemo(() => {
    if (draftTasks.length === 0) return 0;
    const fakeWake = 1_000_000_000_000;
    const { simTasks, endCursor } = draftTasks.reduce<{
      simTasks: Array<{
        id: string;
        stars: number;
        estimatedMinutes: number;
        chunks: number;
        completion: number;
        quality: number;
        proofAccepted: boolean;
        ranked: boolean;
        origin: 'planned' | 'sudden';
        intervals: Array<{ start: number; end: number }>;
        completedAt: number;
        skillWeights: SkillWeights;
        goalLinked: boolean;
      }>;
      endCursor: number;
    }>(
      (acc, t, i) => {
        const durMs = Math.round(t.estimatedMinutes * (selectedMods.includes('DT') ? 0.82 : 1)) * 60_000;
        const start = acc.endCursor;
        const end = start + durMs;
        return {
          endCursor: end + 5 * 60_000,
          simTasks: [
            ...acc.simTasks,
            {
              id: `sim-${i}`,
              stars: t.stars,
              estimatedMinutes: t.estimatedMinutes,
              chunks: t.chunks,
              completion: 1,
              quality: 0.98,
              proofAccepted: t.proofType !== 'none',
              ranked: t.ranked,
              origin: t.origin,
              intervals: [{ start, end }],
              completedAt: end,
              skillWeights: t.skillWeights,
              goalLinked: Boolean(t.goalId),
            },
          ],
        };
      },
      { simTasks: [], endCursor: fakeWake + 30 * 60_000 },
    );
    return computeDay(
      {
        wakeAt: fakeWake,
        sleepAt: Math.max(endCursor + 60 * 60_000, fakeWake + 8 * 3_600_000),
        sleepHours,
        sleepGoalHours: profile.sleepGoalHours,
        mods: selectedMods,
        breaks: [],
        tasks: simTasks,
        trust: profile.trustScore,
      },
      V1,
    ).pp;
  }, [draftTasks, selectedMods, sleepHours, profile.sleepGoalHours, profile.trustScore]);

  async function handleStartDay() {
    if (draftTasks.length === 0) return;
    await startDay(sleepHours, draftTasks, selectedMods);
    setDraftTasks([]);
  }

  async function handleSleep() {
    const closed = await finishDay();
    if (closed) navigate('/results');
  }

  // =========================================================================
  // LIVE DAY MAP VIEW
  // =========================================================================
  if (activeDay) {
    const safeNow = Math.max(now, activeDay.wakeAt + 1000);
    const input = dayMapToInput(activeDay, profile.trustScore, safeNow);
    const status = liveStatus(input, V1, safeNow);
    const openBreak = activeDay.breaks.find((b) => b.end == null) ?? null;
    const submittingTask: DayTask | null = submittingTaskId
      ? activeDay.tasks.find((t) => t.id === submittingTaskId) ?? null
      : null;

    const gracePct =
      status.graceTotalMs > 0 ? Math.round((status.graceRemainingMs / status.graceTotalMs) * 100) : 100;

    return (
      <div className="space-y-6">
        {/* Single Focal Stage: Live Rhythm HUD + Beatmap Timeline */}
        <section className="focal-stage rounded-2xl p-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#1a2640] pb-5">
            {/* Left: Giant Live Combo */}
            <div className="flex items-baseline gap-5">
              <div>
                <div className="text-xs text-slate-400">Live combo</div>
                <div className="font-display flex items-baseline gap-2">
                  <span
                    className={`text-5xl font-bold italic tabular-nums ${
                      status.state === 'idle_broken' ? 'text-rose-400' : 'text-sky-300'
                    }`}
                  >
                    {status.currentCombo}x
                  </span>
                  <span className="font-mono text-sm text-slate-400">
                    max {status.maxCombo}/{status.possibleCombo}
                  </span>
                </div>
              </div>

              <div className="border-l border-[#1a2640] pl-5">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-400">
                    Awake {formatClock(safeNow - activeDay.wakeAt)}
                  </span>
                  <ModBadges mods={activeDay.mods} />
                </div>
                <div className="mt-1 flex items-center gap-2">
                  {status.state === 'working' && (
                    <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-300">
                      <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
                      Timer active — combo protected
                    </span>
                  )}
                  {status.state === 'on_break' && openBreak && (
                    <span className="text-sm font-semibold text-amber-300">
                      Break section ({formatClock(safeNow - openBreak.start)})
                    </span>
                  )}
                  {status.state === 'grace' && (
                    <span className="font-mono text-sm font-semibold text-sky-200">
                      Idle grace: {formatClock(status.graceRemainingMs)} left
                    </span>
                  )}
                  {status.state === 'idle_broken' && (
                    <span className="text-sm font-semibold text-rose-400">
                      Idle gap exceeded grace — start next task to rebuild combo
                    </span>
                  )}
                </div>
                {status.state === 'grace' && (
                  <div className="mt-1.5 h-1.5 w-48 overflow-hidden rounded-full bg-[#060911]">
                    <div
                      style={{ width: `${gracePct}%` }}
                      className={`h-full transition-all ${gracePct < 25 ? 'bg-rose-400' : 'bg-sky-400'}`}
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Right: Live Score / PP + Primary Actions */}
            <div className="flex flex-col items-end gap-3">
              <div className="flex items-baseline gap-6 text-right">
                <div>
                  <div className="text-xs text-slate-400">Score</div>
                  <div className="font-display text-2xl font-bold tabular-nums text-indigo-200">
                    {status.previewScore.toLocaleString()}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">Preview PP</div>
                  <div className="font-display text-2xl font-bold tabular-nums text-emerald-300">
                    {status.previewPP.toFixed(1)}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {openBreak ? (
                  <button
                    type="button"
                    onClick={() => endBreak()}
                    className="flex items-center gap-1.5 rounded-md border border-amber-400/60 bg-amber-500/20 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/30"
                  >
                    <Coffee className="h-3.5 w-3.5" /> Resume from break
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => startBreak('Planned Break')}
                    className="flex items-center gap-1.5 rounded-md border border-[#1a2640] bg-[#0c1220] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-400/50"
                  >
                    <Coffee className="h-3.5 w-3.5" /> Take break
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setShowSuddenForm((v) => !v)}
                  className="flex items-center gap-1 rounded-md border border-[#1a2640] bg-[#0c1220] px-3 py-1.5 text-xs font-medium text-sky-200 hover:border-sky-400/50"
                >
                  <Plus className="h-3.5 w-3.5" /> Sudden task
                </button>

                <button
                  type="button"
                  onClick={handleSleep}
                  className="flex items-center gap-1.5 rounded-md bg-sky-400 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-sky-300"
                >
                  <Moon className="h-3.5 w-3.5" /> Finish Day Map
                </button>
              </div>
            </div>
          </div>

          {/* Beatmap Timeline Scrubber */}
          <div className="mt-4">
            <DayTimelineTrack day={activeDay} endTime={safeNow} breakTimestamps={status.breakTimestamps} />
          </div>
        </section>

        {/* Sudden Task Drawer */}
        {showSuddenForm && (
          <div className="chamber-surface rounded-xl p-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-bold text-slate-100">Add sudden task</h2>
                <p className="text-xs text-slate-400">
                  Start its timer live for 1.0× sudden credit, or log it after the fact at 0.5×.
                </p>
              </div>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-6">
              <input
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="Homework sheet, urgent errand, chore..."
                className="rounded-md border border-[#1a2640] bg-[#060911] px-3 py-2 text-sm text-slate-100 sm:col-span-3"
              />
              <select
                value={customSkill}
                onChange={(e) => setCustomSkill(e.target.value as Skill)}
                className="rounded-md border border-[#1a2640] bg-[#060911] px-2.5 py-2 text-xs text-slate-100 capitalize"
              >
                {SKILLS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <input
                type="number"
                step={0.5}
                min={1}
                max={10}
                value={customStars}
                onChange={(e) => setCustomStars(Number(e.target.value))}
                title="Estimated stars"
                className="rounded-md border border-[#1a2640] bg-[#060911] px-2.5 py-2 font-mono text-xs text-slate-100"
              />
              <input
                type="number"
                min={5}
                max={240}
                value={customMinutes}
                onChange={(e) => setCustomMinutes(Number(e.target.value))}
                title="Estimated minutes"
                className="rounded-md border border-[#1a2640] bg-[#060911] px-2.5 py-2 font-mono text-xs text-slate-100"
              />
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {catalog.slice(0, 4).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      addTaskToActiveDay({
                        title: c.title,
                        origin: 'sudden',
                        ranked: true,
                        catalogId: c.id,
                        stars: c.stars,
                        estimatedMinutes: c.estimatedMinutes,
                        chunks: c.defaultChunks,
                        skillWeights: c.skillWeights,
                        proofType: c.proofType,
                        proofInstructions: c.proofInstructions,
                      });
                      setShowSuddenForm(false);
                    }}
                    className="rounded border border-[#1a2640] bg-[#111a2e] px-2.5 py-1 text-xs text-slate-300 hover:border-sky-400/50 hover:text-sky-200"
                  >
                    + {c.title}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => addCustomTask(true)}
                className="rounded-md bg-sky-400 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-300"
              >
                Add to map
              </button>
            </div>
          </div>
        )}

        {/* Active Task Beatmap Slots */}
        <div className="space-y-2.5">
          {activeDay.tasks.map((t) => {
            const elapsedMs =
              t.intervals.reduce((s, i) => s + (i.end - i.start), 0) +
              (t.activeStart != null ? safeNow - t.activeStart : 0);
            const isRunning = t.activeStart != null;
            const isDone = Boolean(t.submission);

            return (
              <div
                key={t.id}
                style={{ borderLeftColor: starAccentColor(t.stars) }}
                className={`beatmap-slot flex flex-col justify-between gap-4 rounded-xl p-4 sm:flex-row sm:items-center ${
                  isRunning ? 'ring-1 ring-sky-400/70 bg-[#142038]' : ''
                }`}
              >
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <StarPill stars={t.stars} />
                    <span className="text-xs font-medium text-slate-400 capitalize">
                      {Object.keys(t.skillWeights).join(', ')}
                    </span>
                    {t.origin === 'sudden' && (
                      <span className="rounded border border-fuchsia-400/40 bg-fuchsia-950/40 px-2 py-0.5 text-[11px] font-medium text-fuchsia-200">
                        Sudden
                      </span>
                    )}
                    {!t.ranked && (
                      <span className="rounded border border-[#1a2640] bg-[#0c1220] px-2 py-0.5 text-[11px] text-slate-400">
                        Custom
                      </span>
                    )}
                    {t.submission?.result && <JudgementPill judgement={t.submission.result.judgement} />}
                  </div>

                  <h3 className={`font-display text-lg font-semibold ${isDone ? 'text-slate-400 line-through' : 'text-slate-100'}`}>
                    {t.title}
                  </h3>

                  {/* Interactive Chunk Hit Circles + Timer */}
                  <div className="flex flex-wrap items-center gap-4">
                    <span className="flex items-center gap-1.5 font-mono text-xs text-slate-300">
                      <Clock className="h-3.5 w-3.5 text-sky-400" />
                      {formatClock(elapsedMs)} / {t.estimatedMinutes}m
                    </span>

                    <div className="flex items-center gap-1.5" role="group" aria-label={`Chunks for ${t.title}`}>
                      <span className="text-xs text-slate-400">Chunks:</span>
                      {Array.from({ length: t.chunks }, (_, idx) => {
                        const num = idx + 1;
                        const hit = num <= (t.completedChunks ?? 0);
                        return (
                          <button
                            key={num}
                            type="button"
                            disabled={isDone}
                            onClick={() => tapTaskChunk(t.id, hit && t.completedChunks === num ? num - 1 : num)}
                            title={`Tap chunk ${num} of ${t.chunks}`}
                            className={`font-mono flex h-6 w-6 items-center justify-center rounded-full border text-[11px] font-bold transition ${
                              hit
                                ? 'border-sky-300 bg-sky-400 text-slate-950 shadow-[0_0_10px_rgba(56,189,248,0.55)]'
                                : 'border-slate-600 bg-[#080d18] text-slate-400 hover:border-sky-400/60 hover:text-sky-200'
                            } disabled:cursor-default`}
                          >
                            {num}
                          </button>
                        );
                      })}
                    </div>

                    {t.submission?.result && (
                      <span className="font-mono text-xs font-semibold text-sky-300">
                        +{t.submission.result.pp.toFixed(1)} PP  (+{t.submission.result.score.toLocaleString()} pts)
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {!isDone && (
                    <button
                      type="button"
                      onClick={() => toggleTaskTimer(t.id)}
                      className={`flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold transition ${
                        isRunning
                          ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                          : 'border border-sky-400/50 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'
                      }`}
                    >
                      {isRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                      {isRunning ? 'Pause' : 'Start timer'}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setSubmittingTaskId(t.id)}
                    className={`flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold transition ${
                      isDone
                        ? 'border border-[#1a2640] bg-[#0c1220] text-slate-300 hover:border-sky-400/50'
                        : 'bg-emerald-400 text-slate-950 hover:bg-emerald-300'
                    }`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {isDone ? 'Edit proof' : 'Submit'}
                  </button>

                  {!isDone && (
                    <button
                      type="button"
                      onClick={() => removeTaskFromActiveDay(t.id)}
                      aria-label={`Remove ${t.title}`}
                      className="rounded-md border border-[#1a2640] p-2 text-slate-500 hover:border-rose-500/40 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {submittingTask && (
          <TaskCompletionModal task={submittingTask} onClose={() => setSubmittingTaskId(null)} />
        )}
      </div>
    );
  }

  // =========================================================================
  // WAKE-UP / SONG SELECT VIEW
  // =========================================================================
  const totalDraftStars = draftTasks.length
    ? draftTasks.reduce((s, t) => s + t.stars, 0) / draftTasks.length
    : 0;
  const totalDraftMinutes = draftTasks.reduce((s, t) => s + t.estimatedMinutes, 0);
  const totalDraftChunks = draftTasks.reduce((s, t) => s + t.chunks, 0);

  return (
    <div className="grid gap-7 lg:grid-cols-12">
      {/* Left 7 cols: Song-Select Ranked Catalog & Custom Builder */}
      <div className="space-y-5 lg:col-span-7">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-3xl font-bold text-slate-50">Select today&apos;s beatmap</h1>
            <p className="mt-1 text-sm text-slate-400">
              Pull in your weekly quests in one click or queue ranked tasks from the catalog.
            </p>
          </div>
          <button
            type="button"
            onClick={loadWeeklyPlan}
            className="flex items-center gap-1.5 rounded-lg border border-sky-400/50 bg-sky-500/15 px-3.5 py-2 text-xs font-semibold text-sky-200 transition hover:bg-sky-500/25"
          >
            <Sparkles className="h-3.5 w-3.5" /> Load weekly quests ({weeklyGoals.length})
          </button>
        </div>

        {/* Skill filter strip + Custom task toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1a2640] pb-3">
          <div className="flex flex-wrap gap-1.5">
            {(['all', ...SKILLS] as const).map((sk) => (
              <button
                key={sk}
                type="button"
                onClick={() => setSkillFilter(sk)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize ${
                  skillFilter === sk
                    ? 'bg-sky-400 text-slate-950 font-semibold'
                    : 'bg-[#0c1220] text-slate-400 hover:text-slate-200'
                }`}
              >
                {sk}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowCustomBuilder((v) => !v)}
            className="text-xs font-semibold text-sky-300 hover:text-sky-200"
          >
            {showCustomBuilder ? 'Hide custom builder' : '+ Custom task'}
          </button>
        </div>

        {/* Collapsible Custom Task Builder */}
        {showCustomBuilder && (
          <div className="chamber-surface rounded-xl p-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-bold text-slate-100">Create custom task</h2>
              <span className="text-xs text-slate-400">0.6× PP until promoted by admin</span>
            </div>
            <div className="mt-3 grid gap-2.5 sm:grid-cols-6">
              <input
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="e.g. Practice guitar arpeggios"
                className="rounded-md border border-[#1a2640] bg-[#060911] px-3 py-2 text-sm text-slate-100 sm:col-span-3"
              />
              <select
                value={customSkill}
                onChange={(e) => setCustomSkill(e.target.value as Skill)}
                className="rounded-md border border-[#1a2640] bg-[#060911] px-2.5 py-2 text-xs text-slate-100 capitalize"
              >
                {SKILLS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <input
                type="number"
                step={0.5}
                min={1}
                max={10}
                value={customStars}
                onChange={(e) => setCustomStars(Number(e.target.value))}
                title="Difficulty stars"
                className="rounded-md border border-[#1a2640] bg-[#060911] px-2.5 py-2 font-mono text-xs text-slate-100"
              />
              <input
                type="number"
                min={5}
                max={240}
                value={customMinutes}
                onChange={(e) => setCustomMinutes(Number(e.target.value))}
                title="Estimated minutes"
                className="rounded-md border border-[#1a2640] bg-[#060911] px-2.5 py-2 font-mono text-xs text-slate-100"
              />
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3 text-xs text-slate-400">
                <label className="flex items-center gap-1.5">
                  Chunks
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={customChunks}
                    onChange={(e) => setCustomChunks(Number(e.target.value))}
                    className="w-14 rounded border border-[#1a2640] bg-[#060911] px-2 py-1 font-mono text-slate-100"
                  />
                </label>
                <label className="flex items-center gap-1.5">
                  Proof
                  <select
                    value={customProof}
                    onChange={(e) => setCustomProof(e.target.value as ProofType)}
                    className="rounded border border-[#1a2640] bg-[#060911] px-2 py-1 text-slate-100"
                  >
                    <option value="photo">Photo</option>
                    <option value="before_after">Before &amp; after</option>
                    <option value="none">Honor mode</option>
                  </select>
                </label>
              </div>
              <button
                type="button"
                onClick={() => addCustomTask(false)}
                className="rounded-md bg-sky-400 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-300"
              >
                Queue custom task
              </button>
            </div>
          </div>
        )}

        {/* osu! Song-Select style Beatmap Slots */}
        <div className="space-y-2">
          {filteredCatalog.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => addCatalogToDraft(cat.id)}
              style={{ borderLeftColor: starAccentColor(cat.stars) }}
              className="beatmap-slot group flex w-full items-center justify-between gap-4 rounded-lg px-4 py-3 text-left"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2.5">
                  <StarPill stars={cat.stars} />
                  <span className="font-display text-base font-semibold text-slate-100 group-hover:text-sky-200">
                    {cat.title}
                  </span>
                </div>
                <p className="mt-1 line-clamp-1 text-xs text-slate-400">{cat.description}</p>
              </div>
              <div className="shrink-0 text-right font-mono text-xs text-slate-400">
                <div>{cat.estimatedMinutes} min</div>
                <div className="text-[11px] text-slate-500">
                  {cat.defaultChunks} {cat.defaultChunks === 1 ? 'chunk' : 'chunks'}
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Right 5 cols: Sticky Beatmap Sheet (Sleep + Mods + Queue + Launch) */}
      <div className="lg:col-span-5">
        <div className="focal-stage sticky top-6 rounded-2xl p-6">
          <div className="flex items-start justify-between gap-3 border-b border-[#1a2640] pb-4">
            <div>
              <h2 className="font-display text-xl font-bold text-slate-50">Today&apos;s Map Sheet</h2>
              <p className="mt-0.5 font-mono text-xs text-slate-400">
                {draftTasks.length} tasks, {totalDraftChunks} chunks, {totalDraftMinutes} min est.
              </p>
            </div>
            <div className="text-right">
              <div className="text-xs text-slate-400">Est. FC</div>
              <div className="font-display text-2xl font-bold tabular-nums text-sky-300">
                {draftEstimatePP.toFixed(0)} <span className="text-xs">PP</span>
              </div>
            </div>
          </div>

          {/* Sleep Gauge */}
          <div className="mt-4 flex items-center justify-between rounded-lg border border-[#1a2640] bg-[#060911] px-3.5 py-2.5">
            <div>
              <label htmlFor="sleep-hours-input" className="block text-xs font-medium text-slate-200">
                Sleep logged (goal {profile.sleepGoalHours}h)
              </label>
              <span className="text-[11px] text-slate-400">
                {sleepHours >= profile.sleepGoalHours - 0.5 || selectedMods.includes('NF')
                  ? 'Full 1.0× sleep multiplier'
                  : '0.95× short-sleep penalty'}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                id="sleep-hours-input"
                type="number"
                step={0.5}
                min={0}
                max={16}
                value={sleepHours}
                onChange={(e) => setSleepHours(Number(e.target.value))}
                className="w-16 rounded border border-[#1a2640] bg-[#0c1220] px-2 py-1 text-right font-mono text-sm font-bold text-sky-300"
              />
              <span className="font-mono text-xs text-slate-400">h</span>
            </div>
          </div>

          {/* osu! Mod Selector */}
          <div className="mt-4">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-300">Gameplay mods</span>
              <span className="font-mono text-slate-400">
                {selectedMods.length ? `+${selectedMods.join('')}` : 'NoMod (1.00×)'}
              </span>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {DAY_MODS.map((m) => {
                const active = selectedMods.includes(m);
                const info = MOD_DESCRIPTIONS[m];
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => toggleMod(m)}
                    className={`rounded-lg border p-2.5 text-left transition ${
                      active
                        ? 'border-sky-400/70 bg-sky-500/15 text-slate-100'
                        : 'border-[#1a2640] bg-[#080d18] text-slate-400 hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-display text-xs font-bold text-slate-100">
                        +{m} {info.title}
                      </span>
                      <span className="font-mono text-[11px] text-sky-300">{info.mult}</span>
                    </div>
                    <p className="mt-0.5 text-[11px] leading-snug text-slate-400">{info.summary}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Queued Tasks */}
          <div className="mt-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Queued notes</span>
              {draftTasks.length > 0 && (
                <span className="font-mono">Avg ★ {totalDraftStars.toFixed(1)}</span>
              )}
            </div>

            {draftTasks.length === 0 ? (
              <div className="mt-2 rounded-lg border border-dashed border-[#1a2640] px-4 py-8 text-center text-xs text-slate-400">
                Queue at least one task from the catalog or load your weekly quests to unlock the map.
              </div>
            ) : (
              <ul className="mt-2 max-h-64 space-y-1.5 overflow-y-auto pr-1">
                {draftTasks.map((t, idx) => (
                  <li
                    key={`${t.title}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-md border border-[#1a2640] bg-[#080d18] px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-slate-100">{t.title}</div>
                      <div className="font-mono text-[11px] text-slate-400">
                        ★ {t.stars.toFixed(1)} · {t.estimatedMinutes}m · {t.chunks}c
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDraftTasks((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label={`Remove ${t.title} from queue`}
                      className="p-1 text-slate-500 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <button
            type="button"
            disabled={draftTasks.length === 0}
            onClick={handleStartDay}
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg bg-sky-400 px-4 py-3 text-sm font-semibold text-slate-950 transition hover:bg-sky-300 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Play className="h-4 w-4 fill-current" /> Start Day Map
          </button>
        </div>
      </div>
    </div>
  );
}
