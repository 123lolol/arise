import type { DayMap } from '../lib/types';

interface Props {
  day: DayMap;
  endTime: number;
  breakTimestamps?: number[];
}

function fmtTime(ts: number) {
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/**
 * Horizontal osu!-style beatmap timeline scrubber showing:
 * - Active work intervals (sky blue blocks)
 * - Planned break zones (striped amber sections)
 * - Combo break strikes (crimson markers)
 * - Completed task hit notes (emerald / sky / amber dots)
 */
export function DayTimelineTrack({ day, endTime, breakTimestamps = [] }: Props) {
  const start = day.wakeAt;
  const span = Math.max(60_000, endTime - start);
  const pct = (t: number) => Math.min(100, Math.max(0, ((t - start) / span) * 100));

  const workBlocks = day.tasks.flatMap((t) => {
    const base = t.intervals.map((iv) => ({ title: t.title, start: iv.start, end: iv.end }));
    if (t.activeStart != null && endTime > t.activeStart) {
      base.push({ title: t.title, start: t.activeStart, end: endTime });
    }
    return base;
  });

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs text-slate-400">
        <span className="font-mono">Wake {fmtTime(start)}</span>
        <div className="flex flex-wrap items-center gap-3 text-[11px]">
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-sm bg-sky-400" /> Work
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-sm bg-amber-400/70" /> Break
          </span>
          {breakTimestamps.length > 0 && (
            <span className="flex items-center gap-1.5 text-rose-300">
              <span className="h-2.5 w-0.5 bg-rose-400" /> Combo break ({breakTimestamps.length})
            </span>
          )}
        </div>
        <span className="font-mono">{day.sleepAt ? `Sleep ${fmtTime(endTime)}` : `Now ${fmtTime(endTime)}`}</span>
      </div>

      <div className="relative h-7 w-full overflow-hidden rounded-md border border-[#1a2640] bg-[#070b14]">
        {/* Planned breaks */}
        {day.breaks.map((b) => {
          const bEnd = b.end ?? endTime;
          const left = pct(b.start);
          const width = Math.max(0.6, pct(bEnd) - left);
          return (
            <div
              key={b.id}
              title={`${b.label}: ${fmtTime(b.start)} – ${fmtTime(bEnd)}`}
              style={{ left: `${left}%`, width: `${width}%` }}
              className="break-stripes absolute inset-y-0 border-x border-amber-400/40"
            />
          );
        })}

        {/* Work blocks */}
        {workBlocks.map((w, idx) => {
          const left = pct(w.start);
          const width = Math.max(0.8, pct(w.end) - left);
          return (
            <div
              key={`${w.title}-${idx}`}
              title={`${w.title}: ${fmtTime(w.start)} – ${fmtTime(w.end)}`}
              style={{ left: `${left}%`, width: `${width}%` }}
              className="absolute inset-y-1 rounded-xs bg-sky-400/55 ring-1 ring-sky-300/60"
            />
          );
        })}

        {/* Combo break strikes */}
        {breakTimestamps.map((bt, idx) => (
          <div
            key={`brk-${idx}`}
            title={`Procrastination break at ${fmtTime(bt)}`}
            style={{ left: `${pct(bt)}%` }}
            className="absolute inset-y-0 w-0.5 bg-rose-500 shadow-[0_0_8px_#f43f5e]"
          />
        ))}

        {/* Completed task hit notes */}
        {day.tasks
          .filter((t) => t.submission)
          .map((t) => {
            const j = t.submission?.result?.judgement ?? 'good';
            const dotColor =
              j === 'perfect'
                ? 'bg-sky-300 ring-sky-100'
                : j === 'good'
                  ? 'bg-emerald-300 ring-emerald-100'
                  : j === 'meh'
                    ? 'bg-amber-300 ring-amber-100'
                    : 'bg-rose-400 ring-rose-200';
            return (
              <div
                key={`hit-${t.id}`}
                title={`${t.title} (${j}) at ${fmtTime(t.submission!.completedAt)}`}
                style={{ left: `${pct(t.submission!.completedAt)}%` }}
                className={`absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ${dotColor}`}
              />
            );
          })}
      </div>
    </div>
  );
}
