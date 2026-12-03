import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Flame } from 'lucide-react';
import { SKILLS, hunterRank, normalPdf, percentileToZ, type Skill } from '@scoring';
import { HunterRankBadge } from '../components/RankBadge';
import { useArise } from '../lib/context';

export function LeaderboardPage() {
  const { leaderboard } = useArise();
  const [boardFilter, setBoardFilter] = useState<'overall' | Skill>('overall');

  // Dynamically rank players by Overall PP or the selected Skill PP!
  const rankedRows = useMemo(() => {
    const valOf = (entry: (typeof leaderboard)[number]) =>
      boardFilter === 'overall' ? entry.totalPP : entry.skillPP[boardFilter] ?? 0;

    const sorted = [...leaderboard].sort((a, b) => valOf(b) - valOf(a));
    const n = sorted.length;
    return sorted.map((entry, idx) => {
      const pos = idx + 1;
      const pct = n <= 1 ? 1 : (n - pos) / (n - 1);
      return {
        ...entry,
        displayPP: valOf(entry),
        rankPosition: pos,
        percentile: Math.round(pct * 10000) / 10000,
        hunterRank: hunterRank(pct, pos),
      };
    });
  }, [leaderboard, boardFilter]);

  const myRow = rankedRows.find((r) => r.isCurrentUser) ?? rankedRows[0];

  const { curveData, userZ } = useMemo(() => {
    const pct = myRow?.percentile ?? 0.5;
    const zVal = Math.max(-2.9, Math.min(2.9, percentileToZ(Math.min(0.995, Math.max(0.005, pct)))));
    const pts: Array<{ z: number; density: number }> = [];
    for (let i = -30; i <= 30; i++) {
      const z = Number((i / 10).toFixed(1));
      pts.push({ z, density: Number(normalPdf(z).toFixed(4)) });
    }
    return { curveData: pts, userZ: Number(zVal.toFixed(1)) };
  }, [myRow]);

  const rarerPct = ((myRow?.percentile ?? 0) * 100).toFixed(1);

  return (
    <div className="space-y-6">
      {/* Header + Skill Leaderboard Selector */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-slate-50">Global rankings</h1>
          <p className="mt-1 text-sm text-slate-400">
            Standing across active hunters on the normal distribution curve.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(['overall', ...SKILLS] as const).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setBoardFilter(key)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize ${
                boardFilter === key
                  ? 'bg-sky-400 font-semibold text-slate-950'
                  : 'bg-[#0c1220] text-slate-400 hover:text-slate-200'
              }`}
            >
              {key === 'overall' ? 'Overall PP' : key}
            </button>
          ))}
        </div>
      </div>

      {/* Focal Stage: Normal Distribution Bell Curve */}
      <section className="focal-stage rounded-2xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="font-display text-2xl font-bold text-slate-50">
              Rarer than <span className="text-sky-300">{rarerPct}%</span> of players
              {boardFilter !== 'overall' && (
                <span className="ml-2 text-base font-normal text-slate-400 capitalize">in {boardFilter}</span>
              )}
            </div>
            <p className="mt-1 text-sm text-slate-400">
              Rank <strong className="font-mono text-slate-100">#{myRow?.rankPosition}</strong> of {rankedRows.length} hunters, z-score{' '}
              <strong className="font-mono text-sky-300">
                {userZ >= 0 ? `+${userZ}` : userZ}σ
              </strong>
            </p>
          </div>
          {myRow?.hunterRank && <HunterRankBadge rank={myRow.hunterRank} size="lg" />}
        </div>

        <div className="mt-5 h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={curveData} margin={{ top: 20, right: 16, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="bellGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.45} />
                  <stop offset="95%" stopColor="#38bdf8" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <XAxis dataKey="z" tick={{ fill: '#94a3b8', fontSize: 11 }} tickFormatter={(v) => `${v}σ`} />
              <YAxis hide />
              <Tooltip
                formatter={(val) => [String(val), 'Curve density']}
                labelFormatter={(z) => `z = ${z}σ`}
                contentStyle={{
                  backgroundColor: '#0c1220',
                  border: '1px solid #1a2640',
                  borderRadius: '8px',
                  fontSize: '12px',
                }}
              />
              <Area type="monotone" dataKey="density" stroke="#38bdf8" strokeWidth={2.5} fill="url(#bellGrad)" isAnimationActive={false} />
              <ReferenceLine
                x={userZ}
                stroke="#f59e0b"
                strokeWidth={2.5}
                strokeDasharray="4 3"
                label={{ value: 'You', position: 'top', fill: '#f59e0b', fontSize: 12, fontWeight: 700 }}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        <div className="mt-3 flex flex-wrap justify-between gap-2 border-t border-[#1a2640] pt-3 font-mono text-xs text-slate-400">
          <span>Rank E &lt;40%</span>
          <span>Rank D 40–65%</span>
          <span>Rank C 65–85%</span>
          <span>Rank B 85–95%</span>
          <span>Rank A 95–99%</span>
          <span className="text-amber-300">Rank S Top 1%</span>
          <span className="text-sky-300">National Top 10</span>
        </div>
      </section>

      {/* Leaderboard Table */}
      <section className="chamber-surface overflow-hidden rounded-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#1a2640] bg-[#080d18] text-xs font-medium text-slate-400">
              <tr>
                <th className="px-5 py-3">Rank</th>
                <th className="px-5 py-3">Hunter</th>
                <th className="px-5 py-3">Class</th>
                <th className="px-5 py-3 text-right capitalize">
                  {boardFilter === 'overall' ? 'Total PP' : `${boardFilter} PP`}
                </th>
                <th className="px-5 py-3 text-right">Ranked Score</th>
                <th className="px-5 py-3 text-right">Streak</th>
                <th className="px-5 py-3 text-right">Standing</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1a2640]">
              {rankedRows.map((p) => (
                <tr
                  key={p.userId}
                  className={`transition ${
                    p.isCurrentUser ? 'bg-sky-500/12 font-semibold' : 'hover:bg-[#111a2e]/70'
                  }`}
                >
                  <td className="px-5 py-3 font-mono text-slate-300">#{p.rankPosition}</td>
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-2">
                      <span className="rounded border border-[#1a2640] bg-[#080d18] px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                        {p.country}
                      </span>
                      <span className={p.isCurrentUser ? 'text-sky-200' : 'text-slate-100'}>
                        {p.displayName} {p.isCurrentUser && '(You)'}
                      </span>
                    </div>
                  </td>
                  <td className="px-5 py-3">
                    <HunterRankBadge rank={p.hunterRank!} size="sm" />
                  </td>
                  <td className="px-5 py-3 text-right font-mono font-bold text-sky-300">
                    {p.displayPP.toFixed(1)} PP
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-slate-300">
                    {p.totalScore.toLocaleString()}
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-amber-300">
                    <span className="inline-flex items-center gap-1">
                      <Flame className="h-3.5 w-3.5" /> {p.streak}d
                    </span>
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-xs text-slate-400">
                    Top {((1 - (p.percentile ?? 0)) * 100).toFixed(1)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
