import type { DayMap, PlayerAggregate } from './types';

export interface Medal {
  id: string;
  title: string;
  description: string;
  unlocked: boolean;
  tier: 'bronze' | 'silver' | 'gold' | 'prismatic';
}

export function computeMedals(history: DayMap[], stats: PlayerAggregate): Medal[] {
  const finished = history.filter((d) => d.status === 'finished' && d.result);
  const hasFC = finished.some((d) => d.result?.fullCombo);
  const hasSS = finished.some((d) => d.result?.grade === 'SS');
  const hasModClear = finished.some((d) => (d.mods?.length ?? 0) > 0 && (d.result?.pp ?? 0) > 0);
  const hasSDClear = finished.some((d) => d.mods?.includes('SD') && d.result?.comboBreaks === 0);

  return [
    {
      id: 'awakened',
      title: 'First Awakening',
      description: 'Complete your first full Day Map from wake to sleep.',
      unlocked: finished.length >= 1,
      tier: 'bronze',
    },
    {
      id: 'full-combo',
      title: 'Unbroken Rhythm',
      description: 'Finish a Day Map with zero procrastination breaks and every chunk hit.',
      unlocked: hasFC,
      tier: 'gold',
    },
    {
      id: 'flawless-ss',
      title: 'Metronome SS',
      description: 'Earn an SS grade (99.9%+ accuracy + Full Combo) on any Day Map.',
      unlocked: hasSS,
      tier: 'prismatic',
    },
    {
      id: 'overclocked',
      title: 'Modded Contender',
      description: 'Clear a Day Map with HR, DT, or SD enabled.',
      unlocked: hasModClear,
      tier: 'silver',
    },
    {
      id: 'sudden-death',
      title: 'Zero Margin (+SD)',
      description: 'Hold combo across an entire Sudden Death Day Map.',
      unlocked: hasSDClear,
      tier: 'prismatic',
    },
    {
      id: 'streak-4',
      title: 'Iron Continuity',
      description: 'Maintain a 4-day or longer consecutive streak.',
      unlocked: stats.bestStreak >= 4,
      tier: 'silver',
    },
    {
      id: 'upper-tier',
      title: 'B-Rank Vanguard',
      description: 'Climb into the top 15% of active hunters globally.',
      unlocked: stats.percentile >= 0.85,
      tier: 'gold',
    },
  ];
}
