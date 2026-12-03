import { Link } from 'react-router';
import { Award, CheckCircle2, Moon, Play, Sparkles } from 'lucide-react';
import { SKILLS } from '@scoring';
import { DayTimelineTrack } from '../components/DayTimelineTrack';
import { GradeBadge, JudgementPill, ModBadges, StarPill } from '../components/RankBadge';
import { useArise } from '../lib/context';

export function ResultsPage() {
  const { history, lastFinishedDay, setLastFinishedDayId } = useArise();

  if (!lastFinishedDay || !lastFinishedDay.result) {
    return (
      <div className="chamber-surface rounded-2xl p-12 text-center">
        <Award className="mx-auto h-10 w-10 text-sky-400" />
        <h1 className="font-display mt-3 text-2xl font-bold text-slate-100">No completed Day Maps yet</h1>
        <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-400">
          Start a Day Map on Today, complete your tasks, and press Finish Day Map to generate your ranking sheet.
        </p>
        <Link
          to="/"
          className="mt-5 inline-flex items-center gap-2 rounded-lg bg-sky-400 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-sky-300"
        >
          <Play className="h-4 w-4 fill-current" /> Go to Today Map
        </Link>
      </div>
    );
  }

  const res = lastFinishedDay.result;
  const maxSkillVal = Math.max(1, ...SKILLS.map((sk) => res.skillPP[sk] ?? 0));

  return (
    <div className="space-y-6">
      {/* Header + Past-play selector */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="font-display text-3xl font-bold text-slate-50">
              {new Date(lastFinishedDay.wakeAt).toLocaleDateString(undefined, {
                weekday: 'long',
                year: 'numeric',
                month: 'short',
                day: 'numeric',
              })}
            </h1>
            <ModBadges mods={lastFinishedDay.mods} />
          </div>
          <p className="mt-0.5 text-sm text-slate-400">
            {lastFinishedDay.tasks.length} tasks played across {res.awakeMinutes} awake minutes (formula {res.version})
          </p>
        </div>

        <label className="flex items-center gap-2 text-xs text-slate-400">
          <span>Inspect day:</span>
          <select
            value={lastFinishedDay.id}
            onChange={(e) => setLastFinishedDayId(e.target.value)}
            className="rounded-md border border-[#1a2640] bg-[#0c1220] px-3 py-2 font-mono text-xs text-slate-200"
          >
            {history.map((d) => (
              <option key={d.id} value={d.id}>
                {new Date(d.wakeAt).toLocaleDateString()} — {d.result?.pp.toFixed(1) ?? 0} PP ({d.result?.grade ?? 'D'})
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* osu! Asymmetric Ranking Panel */}
      <div className="focal-stage grid gap-6 rounded-2xl p-6 lg:grid-cols-12">
        {/* Left 8 cols: Scoreboard + Hit Matrix + Timeline */}
        <div className="flex flex-col justify-between space-y-5 lg:col-span-8">
          <div className="flex flex-wrap items-baseline justify-between gap-6 border-b border-[#1a2640] pb-4">
            <div>
              <div className="text-xs text-slate-400">Ranked Score</div>
              <div className="font-display text-4xl font-bold tracking-tight tabular-nums text-slate-50">
                {res.score.toLocaleString()}
              </div>
            </div>
            <div className="flex flex-wrap gap-7">
              <div>
                <div className="text-xs text-slate-400">Day PP</div>
                <div className="font-display text-3xl font-bold tabular-nums text-sky-300">{res.pp.toFixed(1)}</div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Accuracy</div>
                <div className="font-display text-3xl font-bold tabular-nums text-emerald-300">
                  {(res.accuracy * 100).toFixed(2)}%
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Max Combo</div>
                <div className="font-display text-3xl font-bold tabular-nums text-amber-300">
                  {res.maxCombo}x <span className="text-sm font-normal text-slate-500">/ {res.possibleCombo}</span>
                </div>
              </div>
            </div>
          </div>

          {/* 2x2 osu! Hit Matrix */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { code: '300', label: 'Perfect', val: res.counts.perfect, color: 'text-sky-300 border-sky-500/35' },
              { code: '240', label: 'Good', val: res.counts.good, color: 'text-emerald-300 border-emerald-500/35' },
              { code: '150', label: 'Meh', val: res.counts.meh, color: 'text-amber-300 border-amber-500/35' },
              { code: 'Miss', label: 'Skipped', val: res.counts.skipped, color: 'text-rose-300 border-rose-500/35' },
            ].map((cell) => (
              <div
                key={cell.code}
                className={`flex items-baseline justify-between rounded-lg border bg-[#080d18] px-3.5 py-2.5 ${cell.color}`}
              >
                <div>
                  <span className="font-display text-sm font-bold">{cell.code}</span>
                  <span className="ml-1.5 text-xs text-slate-400">{cell.label}</span>
                </div>
                <span className="font-mono text-lg font-bold text-slate-100">{cell.val}</span>
              </div>
            ))}
          </div>

          {/* Day Timeline Replay */}
          <div className="rounded-lg border border-[#1a2640] bg-[#080d18] p-3.5">
            <DayTimelineTrack
              day={lastFinishedDay}
              endTime={lastFinishedDay.sleepAt ?? lastFinishedDay.wakeAt + res.awakeMinutes * 60_000}
              breakTimestamps={res.breakTimestamps}
            />
          </div>

          {/* Day Multiplier Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <span>
              Focus density: <strong className="font-mono text-slate-200">{Math.round(res.focusDensity * 100)}%</strong> ({res.productiveMinutes}m active)
            </span>
            <div className="flex flex-wrap gap-2 font-mono">
              {Object.entries(res.factors).map(([k, v]) => (
                <span key={k} className="rounded border border-[#1a2640] bg-[#0c1220] px-2 py-0.5 text-slate-300">
                  {k} <strong className="text-sky-300">{v}×</strong>
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Right 4 cols: Giant Grade Emblem + Skill PP Bars */}
        <div className="flex flex-col justify-between rounded-xl border border-[#1a2640] bg-[#080d18] p-6 lg:col-span-4">
          <div className="flex flex-col items-center py-2 text-center">
            <GradeBadge grade={res.grade} size="xl" />
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              {res.fullCombo && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/60 bg-amber-500/20 px-3 py-0.5 text-xs font-semibold text-amber-200">
                  <Sparkles className="h-3.5 w-3.5" /> Full Combo
                </span>
              )}
              {res.sleepGoalMet !== null && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-3 py-0.5 text-xs font-medium ${
                    res.sleepGoalMet
                      ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300'
                      : 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                  }`}
                >
                  <Moon className="h-3.5 w-3.5" />
                  {res.sleepGoalMet ? 'Sleep goal met' : 'Short sleep'}
                </span>
              )}
            </div>
          </div>

          {/* Skill PP horizontal bars */}
          <div className="mt-5 space-y-2.5 border-t border-[#1a2640] pt-4">
            <div className="text-xs font-medium text-slate-400">Skill PP contribution</div>
            {SKILLS.map((sk) => {
              const val = res.skillPP[sk] ?? 0;
              const w = Math.round((val / maxSkillVal) * 100);
              return (
                <div key={sk} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="capitalize text-slate-300">{sk}</span>
                    <span className="font-mono text-slate-200">{val.toFixed(1)} PP</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-[#111a2e]">
                    <div style={{ width: `${w}%` }} className="h-full rounded-full bg-sky-400" />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Per-Task Score Sheet */}
      <section className="chamber-surface rounded-xl p-5">
        <h2 className="font-display text-lg font-bold text-slate-100">Task breakdown</h2>
        <div className="mt-3 divide-y divide-[#1a2640]">
          {lastFinishedDay.tasks.map((t) => {
            const tr = res.tasks.find((r) => r.id === t.id);
            return (
              <div key={t.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <StarPill stars={t.stars} />
                    {tr && <JudgementPill judgement={tr.judgement} />}
                    <span className="text-xs text-slate-400 capitalize">
                      {t.origin} ({t.ranked ? 'ranked' : 'custom'})
                    </span>
                  </div>
                  <div className="mt-1 font-medium text-slate-100">{t.title}</div>
                  {t.submission?.aiVerdict.reasoning && (
                    <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-400">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                      {t.submission.aiVerdict.reasoning}
                    </p>
                  )}
                </div>
                <div className="text-right font-mono">
                  <div className="text-sm font-bold text-sky-300">+{tr?.pp.toFixed(1) ?? '0.0'} PP</div>
                  <div className="text-xs text-slate-400">+{tr?.score.toLocaleString() ?? 0} pts</div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
