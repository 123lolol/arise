import { useMemo, useState } from 'react';
import { AlertTriangle, Check, Plus, RotateCcw, Sliders } from 'lucide-react';
import { SKILLS, V1, type Skill } from '@scoring';
import { StarPill } from '../components/RankBadge';
import { starAccentColor } from '../lib/colors';
import { useArise } from '../lib/context';
import type { ProofType } from '../lib/types';

export function AdminPage() {
  const { flags, catalog, resolveFlag, addCatalogTask, simulateRework, resetDemoData } = useArise();
  const [tab, setTab] = useState<'flags' | 'catalog' | 'rework'>('flags');

  // New catalog item form
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [category, setCategory] = useState('Physical');
  const [stars, setStars] = useState(4.5);
  const [minutes, setMinutes] = useState(30);
  const [chunks, setChunks] = useState(2);
  const [skill, setSkill] = useState<Skill>('physical');
  const [proofType, setProofType] = useState<ProofType>('photo');

  // PP Rework Simulator knobs
  const [starExp, setStarExp] = useState(V1.starExponent);
  const [graceMin, setGraceMin] = useState(V1.graceMinutes);
  const [unrankedFactor, setUnrankedFactor] = useState(V1.unrankedFactor);
  const [noProofFactor, setNoProofFactor] = useState(V1.noProofFactor);
  const [sleepMiss, setSleepMiss] = useState(V1.sleepMissFactor);
  const [fcBonus, setFcBonus] = useState(V1.fullComboBonus);
  const [hrPP, setHrPP] = useState(V1.modHRPP);

  const sim = useMemo(
    () =>
      simulateRework({
        starExponent: starExp,
        graceMinutes: graceMin,
        unrankedFactor,
        noProofFactor,
        sleepMissFactor: sleepMiss,
        fullComboBonus: fcBonus,
        modHRPP: hrPP,
      }),
    [simulateRework, starExp, graceMin, unrankedFactor, noProofFactor, sleepMiss, fcBonus, hrPP],
  );

  function handleAddCatalog(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    addCatalogTask({
      slug: title.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      title: title.trim(),
      description: desc.trim() || 'Promoted ranked task.',
      category,
      stars,
      estimatedMinutes: minutes,
      defaultChunks: chunks,
      skillWeights: { [skill]: 1 },
      proofType,
      proofInstructions: 'Include handwritten challenge code in proof photo.',
    });
    setTitle('');
    setDesc('');
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-slate-50">Admin &amp; PP reworks</h1>
          <p className="mt-1 text-sm text-slate-400">
            Review flagged proof submissions, promote custom tasks into the ranked catalog, and test formula reworks.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['flags', `Flag queue (${flags.filter((f) => f.status === 'open').length})`],
              ['catalog', `Ranked catalog (${catalog.length})`],
              ['rework', 'PP rework simulator'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`rounded-md px-3.5 py-2 text-xs font-semibold ${
                tab === key ? 'bg-sky-400 text-slate-950' : 'bg-[#0c1220] text-slate-400 hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: ANTI-CHEAT FLAGS */}
      {tab === 'flags' && (
        <div className="space-y-3">
          {flags.map((f) => (
            <div
              key={f.id}
              className="chamber-surface flex flex-col justify-between gap-4 rounded-xl p-5 sm:flex-row sm:items-center"
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded px-2 py-0.5 font-mono text-xs font-semibold capitalize ${
                      f.severity === 'high'
                        ? 'bg-rose-500/20 text-rose-300'
                        : f.severity === 'medium'
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {f.severity} ({Math.round(f.suspicionScore * 100)}% suspicion)
                  </span>
                  <span className="font-semibold text-slate-200">{f.userName}</span>
                  <span className="rounded border border-[#1a2640] px-2 py-0.5 text-xs text-slate-400 capitalize">
                    {f.status}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                  <AlertTriangle className="h-4 w-4 text-amber-400" /> {f.reason}
                </div>
                <p className="text-xs text-slate-400">
                  Task: <strong className="text-slate-200">{f.taskTitle}</strong> — {f.notes}
                </p>
              </div>

              {f.status === 'open' && (
                <div className="flex shrink-0 flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => resolveFlag(f.id, 'dismissed')}
                    className="flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25"
                  >
                    <Check className="h-3.5 w-3.5" /> Dismiss
                  </button>
                  <button
                    type="button"
                    onClick={() => resolveFlag(f.id, 'penalized')}
                    className="rounded-md border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/25"
                  >
                    Penalize trust (-15%)
                  </button>
                  <button
                    type="button"
                    onClick={() => resolveFlag(f.id, 'voided')}
                    className="rounded-md border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/25"
                  >
                    Void submission
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* TAB 2: RANKED CATALOG */}
      {tab === 'catalog' && (
        <div className="space-y-5">
          <form onSubmit={handleAddCatalog} className="chamber-surface grid gap-3 rounded-xl p-5 sm:grid-cols-6">
            <div className="sm:col-span-6">
              <h2 className="font-display text-base font-bold text-slate-100">Promote task to Ranked Catalog</h2>
              <p className="text-xs text-slate-400">
                Ranked tasks grant 1.0× catalog status instead of the 0.6× custom cap.
              </p>
            </div>

            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Task title..."
              className="rounded-md border border-[#1a2640] bg-[#060911] px-3 py-2 text-sm text-slate-100 sm:col-span-3"
            />
            <input
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="Category"
              className="rounded-md border border-[#1a2640] bg-[#060911] px-3 py-2 text-xs text-slate-100"
            />
            <select
              aria-label="Primary skill"
              value={skill}
              onChange={(e) => setSkill(e.target.value as Skill)}
              className="rounded-md border border-[#1a2640] bg-[#060911] px-2.5 py-2 text-xs text-slate-100 capitalize"
            >
              {SKILLS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <select
              aria-label="Proof requirement"
              value={proofType}
              onChange={(e) => setProofType(e.target.value as ProofType)}
              className="rounded-md border border-[#1a2640] bg-[#060911] px-2.5 py-2 text-xs text-slate-100"
            >
              <option value="photo">Photo</option>
              <option value="before_after">Before &amp; after</option>
              <option value="none">Honor mode</option>
            </select>

            <input
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              placeholder="Description & verification criteria..."
              className="rounded-md border border-[#1a2640] bg-[#060911] px-3 py-2 text-xs text-slate-100 sm:col-span-2"
            />
            <label className="flex items-center gap-1.5 font-mono text-xs text-slate-400">
              ★
              <input
                type="number"
                step={0.5}
                min={1}
                max={10}
                value={stars}
                onChange={(e) => setStars(Number(e.target.value))}
                className="w-full rounded-md border border-[#1a2640] bg-[#060911] px-2 py-2 text-slate-100"
              />
            </label>
            <label className="flex items-center gap-1.5 font-mono text-xs text-slate-400">
              Min
              <input
                type="number"
                min={5}
                max={240}
                value={minutes}
                onChange={(e) => setMinutes(Number(e.target.value))}
                className="w-full rounded-md border border-[#1a2640] bg-[#060911] px-2 py-2 text-slate-100"
              />
            </label>
            <label className="flex items-center gap-1.5 font-mono text-xs text-slate-400">
              Chunks
              <input
                type="number"
                min={1}
                max={12}
                value={chunks}
                onChange={(e) => setChunks(Number(e.target.value))}
                className="w-full rounded-md border border-[#1a2640] bg-[#060911] px-2 py-2 text-slate-100"
              />
            </label>
            <button
              type="submit"
              className="flex items-center justify-center gap-1 rounded-md bg-sky-400 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-300"
            >
              <Plus className="h-4 w-4" /> Promote
            </button>
          </form>

          <div className="grid gap-3 sm:grid-cols-2">
            {catalog.map((c) => (
              <div
                key={c.id}
                style={{ borderLeftColor: starAccentColor(c.stars) }}
                className="beatmap-slot rounded-lg p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <StarPill stars={c.stars} />
                  <span className="font-mono text-xs text-slate-400">
                    {c.estimatedMinutes}m · {c.defaultChunks}c · {c.proofType}
                  </span>
                </div>
                <div className="font-display mt-2 font-semibold text-slate-100">{c.title}</div>
                <p className="mt-0.5 text-xs text-slate-400">{c.description}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: PP REWORK SIMULATOR */}
      {tab === 'rework' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="chamber-surface space-y-4 rounded-xl p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display flex items-center gap-2 text-base font-bold text-slate-100">
                <Sliders className="h-4 w-4 text-sky-400" /> Formula parameters (v1 → sim-v2)
              </h2>
              <button
                type="button"
                onClick={() => {
                  setStarExp(V1.starExponent);
                  setGraceMin(V1.graceMinutes);
                  setUnrankedFactor(V1.unrankedFactor);
                  setNoProofFactor(V1.noProofFactor);
                  setSleepMiss(V1.sleepMissFactor);
                  setFcBonus(V1.fullComboBonus);
                  setHrPP(V1.modHRPP);
                }}
                className="flex items-center gap-1 text-xs text-slate-400 hover:text-sky-300"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset v1
              </button>
            </div>

            {[
              { label: 'Star exponent (difficulty curve)', val: starExp, set: setStarExp, min: 1.2, max: 2.4, step: 0.05 },
              { label: 'Idle grace window (minutes)', val: graceMin, set: setGraceMin, min: 5, max: 45, step: 5 },
              { label: 'Custom task multiplier', val: unrankedFactor, set: setUnrankedFactor, min: 0.2, max: 1.0, step: 0.05 },
              { label: 'No-proof multiplier', val: noProofFactor, set: setNoProofFactor, min: 0.3, max: 1.0, step: 0.05 },
              { label: 'Short-sleep multiplier', val: sleepMiss, set: setSleepMiss, min: 0.75, max: 1.0, step: 0.05 },
              { label: 'Full Combo bonus', val: fcBonus, set: setFcBonus, min: 1.0, max: 1.35, step: 0.05 },
              { label: '+HR mod PP multiplier', val: hrPP, set: setHrPP, min: 1.0, max: 1.35, step: 0.02 },
            ].map((knob) => (
              <div key={knob.label}>
                <div className="flex justify-between text-xs">
                  <span className="text-slate-300">{knob.label}</span>
                  <span className="font-mono font-bold text-sky-300">{knob.val}</span>
                </div>
                <input
                  type="range"
                  min={knob.min}
                  max={knob.max}
                  step={knob.step}
                  value={knob.val}
                  onChange={(e) => knob.set(Number(e.target.value))}
                  className="mt-1 w-full accent-sky-400"
                />
              </div>
            ))}

            <div className="rounded-lg border border-[#1a2640] bg-[#080d18] p-3 text-xs text-slate-400">
              To run a global rework on Supabase without re-calling Gemini, add your config to{' '}
              <code className="font-mono text-sky-300">config.ts</code> and run{' '}
              <code className="font-mono text-sky-300">node scripts/recalc-pp.ts --version v2 --dry-run</code>.
            </div>
          </div>

          <div className="focal-stage flex flex-col justify-between space-y-4 rounded-xl p-5">
            <div className="space-y-4">
              <h2 className="font-display text-base font-bold text-slate-100">Rework impact preview</h2>

              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg border border-[#1a2640] bg-[#080d18] p-3.5">
                  <div className="text-xs text-slate-400">Active v1 Total PP</div>
                  <div className="font-display mt-1 text-2xl font-bold tabular-nums text-slate-200">
                    {sim.oldPP.toFixed(1)}
                  </div>
                </div>
                <div className="rounded-lg border border-sky-400/40 bg-[#111a2e] p-3.5">
                  <div className="text-xs text-sky-300">Simulated v2 Total PP</div>
                  <div className="font-display mt-1 flex items-baseline gap-2">
                    <span className="text-2xl font-bold tabular-nums text-sky-200">{sim.newPP.toFixed(1)}</span>
                    <span
                      className={`font-mono text-xs font-bold ${
                        sim.newPP >= sim.oldPP ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {sim.newPP >= sim.oldPP ? '+' : ''}
                      {(sim.newPP - sim.oldPP).toFixed(1)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="divide-y divide-[#1a2640] rounded-lg border border-[#1a2640] bg-[#080d18]">
                {sim.dayDiffs.map((d) => {
                  const diff = d.newPP - d.oldPP;
                  return (
                    <div key={d.dayId} className="flex items-center justify-between px-3.5 py-2.5 font-mono text-xs">
                      <span className="text-slate-300">{d.date}</span>
                      <div className="flex items-center gap-3">
                        <span className="text-slate-500">{d.oldPP.toFixed(1)} →</span>
                        <span className="font-bold text-sky-200">{d.newPP.toFixed(1)} PP</span>
                        <span className={diff >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                          ({diff >= 0 ? '+' : ''}
                          {diff.toFixed(1)})
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={resetDemoData}
                className="rounded-md border border-rose-500/35 bg-rose-950/30 px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-950/60"
              >
                Reset local demo data
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
