import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  Area,
  AreaChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Award, Flame, Moon, ShieldCheck } from 'lucide-react';
import { SKILLS, V1 } from '@scoring';
import { GradeBadge, HunterRankBadge, ModBadges } from '../components/RankBadge';
import { computeMedals } from '../lib/achievements';
import { useArise } from '../lib/context';

export function ProfilePage() {
  const navigate = useNavigate();
  const { profile, playerStats, history, updateProfile, setLastFinishedDayId } = useArise();
  const [playsTab, setPlaysTab] = useState<'top100' | 'recent'>('top100');
  const [nameDraft, setNameDraft] = useState(profile.displayName);
  const [countryDraft, setCountryDraft] = useState(profile.country);
  const [sleepDraft, setSleepDraft] = useState(profile.sleepGoalHours);

  const radarData = useMemo(
    () =>
      SKILLS.map((sk) => ({
        skill: sk.charAt(0).toUpperCase() + sk.slice(1),
        pp: Math.round(playerStats.skillPP[sk] ?? 0),
      })),
    [playerStats.skillPP],
  );

  const chronological = useMemo(
    () =>
      [...history]
        .filter((d) => d.result)
        .sort((a, b) => a.wakeAt - b.wakeAt)
        .map((d) => ({
          date: new Date(d.wakeAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
          pp: d.result!.pp,
          score: d.result!.score,
        })),
    [history],
  );

  const top100 = useMemo(
    () =>
      [...history]
        .filter((d) => d.result)
        .sort((a, b) => b.result!.pp - a.result!.pp)
        .slice(0, 100),
    [history],
  );

  const recent = useMemo(
    () => [...history].filter((d) => d.result).sort((a, b) => b.wakeAt - a.wakeAt),
    [history],
  );

  const medals = useMemo(() => computeMedals(history, playerStats), [history, playerStats]);

  function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    updateProfile({
      displayName: nameDraft.trim() || profile.displayName,
      country: countryDraft.trim().toUpperCase().slice(0, 3) || profile.country,
      sleepGoalHours: sleepDraft,
    });
  }

  return (
    <div className="space-y-6">
      {/* Hunter Dossier Focal Header */}
      <section className="focal-stage rounded-2xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-6">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-3">
              <span className="rounded border border-[#1a2640] bg-[#080d18] px-2 py-0.5 font-mono text-xs text-slate-300">
                {profile.country}
              </span>
              <h1 className="font-display text-3xl font-bold text-slate-50">{profile.displayName}</h1>
              <HunterRankBadge rank={playerStats.hunterRank} size="lg" />
            </div>
            <p className="text-sm text-slate-400">
              Global <strong className="font-mono text-sky-300">#{playerStats.rankPosition}</strong> (top{' '}
              <strong className="font-mono text-sky-300">{((1 - playerStats.percentile) * 100).toFixed(1)}%</strong>) across{' '}
              {playerStats.activeDays} completed Day Maps
            </p>
          </div>

          <div className="flex flex-wrap gap-7">
            <div>
              <div className="text-xs text-slate-400">Total PP</div>
              <div className="font-display text-3xl font-bold tabular-nums text-sky-300">
                {playerStats.totalPP.toFixed(1)}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-400">Ranked Score</div>
              <div className="font-display text-3xl font-bold tabular-nums text-indigo-200">
                {playerStats.totalScore.toLocaleString()}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-400">Streak</div>
              <div className="font-display flex items-center gap-1 text-3xl font-bold tabular-nums text-amber-300">
                <Flame className="h-6 w-6" />
                {playerStats.streak}d
                <span className="ml-1 font-mono text-xs font-normal text-slate-500">
                  (best {playerStats.bestStreak}d)
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Skill Radar + Daily PP History + Hunter Settings */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* 5-Skill Radar */}
        <div className="chamber-surface rounded-xl p-5 lg:col-span-5">
          <h2 className="font-display text-base font-bold text-slate-100">Skill balance</h2>
          <p className="text-xs text-slate-400">Weighted PP across all five real-life skill domains.</p>
          <div className="mt-2 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={radarData} cx="50%" cy="50%" outerRadius="72%">
                <PolarGrid stroke="#1a2640" />
                <PolarAngleAxis dataKey="skill" tick={{ fill: '#cbd5e1', fontSize: 12 }} />
                <PolarRadiusAxis tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} />
                <Radar
                  name="Skill PP"
                  dataKey="pp"
                  stroke="#38bdf8"
                  strokeWidth={2}
                  fill="#38bdf8"
                  fillOpacity={0.26}
                  isAnimationActive={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0c1220',
                    border: '1px solid #1a2640',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Daily PP Progression Chart */}
        <div className="chamber-surface rounded-xl p-5 lg:col-span-4">
          <h2 className="font-display text-base font-bold text-slate-100">Day PP progression</h2>
          <p className="text-xs text-slate-400">Raw Day PP earned on each finished map.</p>
          <div className="mt-4 h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chronological} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="ppHistGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.45} />
                    <stop offset="95%" stopColor="#38bdf8" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="date" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                <YAxis tick={{ fill: '#64748b', fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0c1220',
                    border: '1px solid #1a2640',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Area type="monotone" dataKey="pp" stroke="#38bdf8" strokeWidth={2} fill="url(#ppHistGrad)" isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Settings */}
        <form onSubmit={saveSettings} className="chamber-surface flex flex-col justify-between rounded-xl p-5 lg:col-span-3">
          <div className="space-y-3.5">
            <h2 className="font-display text-base font-bold text-slate-100">Settings</h2>
            <div>
              <label htmlFor="prof-name" className="block text-xs text-slate-400">
                Display name
              </label>
              <input
                id="prof-name"
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#1a2640] bg-[#060911] px-3 py-1.5 text-sm text-slate-100"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="prof-country" className="block text-xs text-slate-400">
                  Region code
                </label>
                <input
                  id="prof-country"
                  maxLength={3}
                  value={countryDraft}
                  onChange={(e) => setCountryDraft(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#1a2640] bg-[#060911] px-3 py-1.5 font-mono text-sm uppercase text-slate-100"
                />
              </div>
              <div>
                <label htmlFor="prof-sleep" className="flex items-center gap-1 text-xs text-slate-400">
                  <Moon className="h-3 w-3 text-sky-400" /> Sleep goal
                </label>
                <input
                  id="prof-sleep"
                  type="number"
                  step={0.5}
                  min={5}
                  max={11}
                  value={sleepDraft}
                  onChange={(e) => setSleepDraft(Number(e.target.value))}
                  className="mt-1 w-full rounded-md border border-[#1a2640] bg-[#060911] px-3 py-1.5 font-mono text-sm text-sky-300"
                />
              </div>
            </div>

            <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/20 p-2.5 text-xs text-emerald-200">
              <div className="flex items-center gap-1.5 font-semibold">
                <ShieldCheck className="h-4 w-4" /> Trust {Math.round(profile.trustScore * 100)}%
              </div>
              <p className="mt-0.5 text-[11px] text-emerald-200/75">
                Verified proofs preserve your 1.0× trust factor.
              </p>
            </div>
          </div>

          <button
            type="submit"
            className="mt-4 w-full rounded-md bg-sky-400 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-300"
          >
            Save changes
          </button>
        </form>
      </div>

      {/* Medals / Titles */}
      <section className="chamber-surface rounded-xl p-5">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-slate-100">Medals &amp; hunter titles</h2>
          <span className="font-mono text-xs text-slate-400">
            {medals.filter((m) => m.unlocked).length} / {medals.length} unlocked
          </span>
        </div>
        <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {medals.map((m) => (
            <div
              key={m.id}
              className={`rounded-lg border p-3 ${
                m.unlocked
                  ? 'border-sky-400/40 bg-[#111a2e]'
                  : 'border-[#1a2640] bg-[#080d18] opacity-50'
              }`}
            >
              <div className="flex items-center gap-2">
                <Award
                  className={`h-4 w-4 shrink-0 ${
                    m.unlocked
                      ? m.tier === 'prismatic'
                        ? 'text-amber-300'
                        : m.tier === 'gold'
                          ? 'text-yellow-300'
                          : 'text-sky-300'
                      : 'text-slate-600'
                  }`}
                />
                <span className="font-display text-sm font-bold text-slate-100">{m.title}</span>
              </div>
              <p className="mt-1 text-xs text-slate-400">{m.description}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Top 100 Days & Recent Plays */}
      <section className="chamber-surface rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1a2640] pb-3">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setPlaysTab('top100')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold ${
                playsTab === 'top100' ? 'bg-sky-400 text-slate-950' : 'bg-[#080d18] text-slate-400 hover:text-slate-200'
              }`}
            >
              Top 100 Days ({top100.length})
            </button>
            <button
              type="button"
              onClick={() => setPlaysTab('recent')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold ${
                playsTab === 'recent' ? 'bg-sky-400 text-slate-950' : 'bg-[#080d18] text-slate-400 hover:text-slate-200'
              }`}
            >
              Recent Plays ({recent.length})
            </button>
          </div>
          <span className="text-xs text-slate-400">
            Weighted 100%, 95%, 90%… across your best 100 days
          </span>
        </div>

        <div className="mt-2 divide-y divide-[#1a2640]">
          {(playsTab === 'top100' ? top100 : recent).map((d, idx) => {
            const res = d.result!;
            const weight = Math.pow(V1.weightDecay, idx);
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => {
                  setLastFinishedDayId(d.id);
                  navigate('/results');
                }}
                className="flex w-full flex-wrap items-center justify-between gap-3 px-2 py-3 text-left transition hover:bg-[#111a2e]"
              >
                <div className="flex items-center gap-3.5">
                  <span className="w-6 font-mono text-xs text-slate-500">#{idx + 1}</span>
                  <GradeBadge grade={res.grade} size="sm" />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-100">
                        {new Date(d.wakeAt).toLocaleDateString(undefined, {
                          weekday: 'short',
                          month: 'short',
                          day: 'numeric',
                        })}
                      </span>
                      <ModBadges mods={d.mods} />
                      {res.fullCombo && (
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-300">
                          FC
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 font-mono text-xs text-slate-400">
                      {d.tasks.length} tasks, {(res.accuracy * 100).toFixed(1)}% acc, {res.maxCombo}x combo,{' '}
                      {res.score.toLocaleString()} pts
                    </div>
                  </div>
                </div>

                <div className="text-right font-mono">
                  <div className="text-sm font-bold text-sky-300">{res.pp.toFixed(1)} PP</div>
                  {playsTab === 'top100' && (
                    <div className="text-[11px] text-slate-400">
                      {(weight * 100).toFixed(0)}% weight ({(res.pp * weight).toFixed(1)} net)
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
