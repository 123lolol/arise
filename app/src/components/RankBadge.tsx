import type { DayMod, Grade, HunterRank, Judgement } from '@scoring';

const HUNTER_STYLES: Record<HunterRank, string> = {
  E: 'border-slate-600/60 bg-slate-900 text-slate-300',
  D: 'border-emerald-500/45 bg-emerald-950/60 text-emerald-300',
  C: 'border-sky-500/45 bg-sky-950/60 text-sky-300',
  B: 'border-indigo-400/55 bg-indigo-950/60 text-indigo-200',
  A: 'border-fuchsia-400/55 bg-fuchsia-950/60 text-fuchsia-200',
  S: 'border-amber-400/70 bg-amber-950/60 text-amber-200 shadow-[0_0_16px_-4px_rgba(245,158,11,0.5)]',
  National:
    'border-sky-300/80 bg-gradient-to-r from-sky-500/30 to-indigo-500/30 text-sky-100 shadow-[0_0_20px_-4px_rgba(56,189,248,0.7)]',
};

export function HunterRankBadge({ rank, size = 'md' }: { rank: HunterRank; size?: 'sm' | 'md' | 'lg' }) {
  const dims =
    size === 'lg'
      ? 'px-3.5 py-1 text-sm font-bold'
      : size === 'sm'
        ? 'px-2 py-0.5 text-[11px] font-semibold'
        : 'px-2.5 py-0.5 text-xs font-bold';
  return (
    <span className={`font-display inline-flex items-center rounded border tracking-wide ${HUNTER_STYLES[rank]} ${dims}`}>
      {rank === 'National' ? 'National Hunter' : `Rank ${rank}`}
    </span>
  );
}

const GRADE_STYLES: Record<Grade, string> = {
  SS: 'text-amber-300 drop-shadow-[0_0_22px_rgba(245,158,11,0.65)]',
  S: 'text-yellow-300 drop-shadow-[0_0_16px_rgba(250,204,21,0.45)]',
  A: 'text-emerald-400',
  B: 'text-sky-400',
  C: 'text-violet-400',
  D: 'text-rose-400',
};

export function GradeBadge({ grade, size = 'md' }: { grade: Grade; size?: 'sm' | 'md' | 'xl' }) {
  const cls =
    size === 'xl'
      ? 'text-8xl font-bold italic tracking-tight'
      : size === 'sm'
        ? 'text-lg font-bold italic'
        : 'text-3xl font-bold italic';
  return <span className={`font-display leading-none select-none ${GRADE_STYLES[grade]} ${cls}`}>{grade}</span>;
}

const JUDGEMENT_STYLES: Record<Judgement, string> = {
  perfect: 'bg-sky-500/15 text-sky-200 border-sky-400/45',
  good: 'bg-emerald-500/15 text-emerald-200 border-emerald-400/45',
  meh: 'bg-amber-500/15 text-amber-200 border-amber-400/45',
  skipped: 'bg-rose-500/15 text-rose-300 border-rose-500/40',
};

export function JudgementPill({ judgement }: { judgement: Judgement }) {
  const label =
    judgement === 'perfect'
      ? '300 Perfect'
      : judgement === 'good'
        ? '240 Good'
        : judgement === 'meh'
          ? '150 Meh'
          : 'Skipped';
  return (
    <span className={`inline-flex items-center rounded border px-2 py-0.5 font-mono text-[11px] font-medium ${JUDGEMENT_STYLES[judgement]}`}>
      {label}
    </span>
  );
}

export function StarPill({ stars }: { stars: number }) {
  const color =
    stars >= 6.5
      ? 'border-rose-400/50 bg-rose-950/50 text-rose-200'
      : stars >= 5.0
        ? 'border-amber-400/50 bg-amber-950/50 text-amber-200'
        : stars >= 3.5
          ? 'border-sky-400/50 bg-sky-950/50 text-sky-200'
          : 'border-emerald-400/45 bg-emerald-950/45 text-emerald-200';
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded border px-2 py-0.5 font-mono text-xs font-semibold whitespace-nowrap ${color}`}>
      ★ {stars.toFixed(1)}
    </span>
  );
}

const MOD_INFO: Record<DayMod, { name: string; style: string }> = {
  HR: { name: 'Hard Rock: 10m grace, 98% Perfect threshold (+12% PP)', style: 'border-rose-400/60 bg-rose-950/60 text-rose-200' },
  DT: { name: 'Double Time: finish within 85% est. time (+15% PP)', style: 'border-amber-400/60 bg-amber-950/60 text-amber-200' },
  SD: { name: 'Sudden Death: +18% PP on FC, -50% PP if combo breaks', style: 'border-fuchsia-400/60 bg-fuchsia-950/60 text-fuchsia-200' },
  NF: { name: 'No Fail: 40m grace, no sleep penalty (0.85× PP)', style: 'border-emerald-400/50 bg-emerald-950/50 text-emerald-200' },
};

export function ModBadges({ mods }: { mods?: readonly DayMod[] }) {
  if (!mods || mods.length === 0) return null;
  return (
    <span className="inline-flex items-center gap-1">
      {mods.map((m) => (
        <span
          key={m}
          title={MOD_INFO[m].name}
          className={`font-display inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-bold ${MOD_INFO[m].style}`}
        >
          +{m}
        </span>
      ))}
    </span>
  );
}
