import { useState } from 'react';
import { CheckCircle2, Circle, Plus, Trash2 } from 'lucide-react';
import { SKILLS, type Skill } from '@scoring';
import { StarPill } from '../components/RankBadge';
import { useArise } from '../lib/context';
import type { GoalHorizon } from '../lib/types';

const HORIZONS: Array<{ key: GoalHorizon; label: string; subtitle: string }> = [
  { key: 'yearly', label: 'Yearly vision', subtitle: 'Long-range milestones guiding the year' },
  { key: 'monthly', label: 'Monthly targets', subtitle: 'Concrete outcomes to finish this month' },
  { key: 'weekly', label: 'Weekly quests', subtitle: 'Auto-populates your morning map (+5% PP bonus)' },
];

export function PlannerPage() {
  const { goals, addGoal, toggleGoalStatus, deleteGoal } = useArise();
  const [horizon, setHorizon] = useState<GoalHorizon>('weekly');
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [parentId, setParentId] = useState<string>('');
  const [skill, setSkill] = useState<Skill>('academic');
  const [stars, setStars] = useState(4.5);
  const [minutes, setMinutes] = useState(45);
  const [chunks, setChunks] = useState(2);

  const parentOptions =
    horizon === 'monthly'
      ? goals.filter((g) => g.horizon === 'yearly')
      : horizon === 'weekly'
        ? goals.filter((g) => g.horizon === 'monthly' || g.horizon === 'yearly')
        : [];

  function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    addGoal({
      parentId: parentId || null,
      horizon,
      title: title.trim(),
      notes: notes.trim(),
      skillWeights: { [skill]: 1 },
      defaultStars: stars,
      defaultMinutes: minutes,
      defaultChunks: chunks,
    });
    setTitle('');
    setNotes('');
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold text-slate-50">Campaign planner</h1>
        <p className="mt-1 text-sm text-slate-400">
          Break yearly ambitions into monthly targets and weekly quests so waking up never starts from a blank page.
        </p>
      </div>

      {/* Add Goal Form */}
      <form onSubmit={handleAdd} className="chamber-surface grid gap-3 rounded-xl p-5 sm:grid-cols-6">
        <select
          aria-label="Goal horizon"
          value={horizon}
          onChange={(e) => {
            setHorizon(e.target.value as GoalHorizon);
            setParentId('');
          }}
          className="rounded-md border border-[#1a2640] bg-[#060911] px-3 py-2 text-xs font-semibold text-sky-200 capitalize"
        >
          <option value="yearly">Yearly</option>
          <option value="monthly">Monthly</option>
          <option value="weekly">Weekly</option>
        </select>

        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Quest or milestone title..."
          className="rounded-md border border-[#1a2640] bg-[#060911] px-3 py-2 text-sm text-slate-100 sm:col-span-3"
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

        <button
          type="submit"
          className="flex items-center justify-center gap-1.5 rounded-md bg-sky-400 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-300"
        >
          <Plus className="h-4 w-4" /> Add goal
        </button>

        <input
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Optional notes..."
          className="rounded-md border border-[#1a2640] bg-[#060911] px-3 py-1.5 text-xs text-slate-200 sm:col-span-2"
        />

        {parentOptions.length > 0 ? (
          <select
            aria-label="Parent goal"
            value={parentId}
            onChange={(e) => setParentId(e.target.value)}
            className="rounded-md border border-[#1a2640] bg-[#060911] px-2.5 py-1.5 text-xs text-slate-300 sm:col-span-2"
          >
            <option value="">Link to parent goal (optional)</option>
            {parentOptions.map((p) => (
              <option key={p.id} value={p.id}>
                [{p.horizon}] {p.title}
              </option>
            ))}
          </select>
        ) : (
          <div className="hidden sm:col-span-2 sm:block" />
        )}

        <div className="flex items-center gap-3 font-mono text-xs text-slate-400 sm:col-span-2">
          <label className="flex items-center gap-1">
            ★
            <input
              type="number"
              step={0.5}
              min={1}
              max={10}
              value={stars}
              onChange={(e) => setStars(Number(e.target.value))}
              className="w-14 rounded border border-[#1a2640] bg-[#060911] px-1.5 py-1 text-slate-100"
            />
          </label>
          <label className="flex items-center gap-1">
            Min
            <input
              type="number"
              min={5}
              max={240}
              value={minutes}
              onChange={(e) => setMinutes(Number(e.target.value))}
              className="w-14 rounded border border-[#1a2640] bg-[#060911] px-1.5 py-1 text-slate-100"
            />
          </label>
          <label className="flex items-center gap-1">
            Chunks
            <input
              type="number"
              min={1}
              max={10}
              value={chunks}
              onChange={(e) => setChunks(Number(e.target.value))}
              className="w-12 rounded border border-[#1a2640] bg-[#060911] px-1.5 py-1 text-slate-100"
            />
          </label>
        </div>
      </form>

      {/* Three Horizon Columns */}
      <div className="grid gap-5 lg:grid-cols-3">
        {HORIZONS.map((h) => {
          const list = goals.filter((g) => g.horizon === h.key);
          return (
            <section key={h.key} className="chamber-surface flex flex-col rounded-xl p-5">
              <div className="border-b border-[#1a2640] pb-3">
                <div className="flex items-baseline justify-between">
                  <h2 className="font-display text-lg font-bold text-slate-100">{h.label}</h2>
                  <span className="font-mono text-xs text-slate-500">{list.length}</span>
                </div>
                <p className="mt-0.5 text-xs text-slate-400">{h.subtitle}</p>
              </div>

              <div className="mt-3 flex-1 space-y-2.5">
                {list.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-500">
                    No {h.key} goals yet. Use the form above to add one.
                  </p>
                ) : (
                  list.map((g) => {
                    const parent = g.parentId ? goals.find((p) => p.id === g.parentId) : null;
                    return (
                      <div
                        key={g.id}
                        className="rounded-lg border border-[#1a2640] bg-[#080d18] p-3.5 transition hover:border-sky-400/40"
                      >
                        <div className="flex items-start justify-between gap-2.5">
                          <button
                            type="button"
                            onClick={() => toggleGoalStatus(g.id)}
                            aria-label={`Mark ${g.title} ${g.status === 'completed' ? 'active' : 'completed'}`}
                            className="mt-0.5 text-sky-400 hover:text-sky-300"
                          >
                            {g.status === 'completed' ? (
                              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                            ) : (
                              <Circle className="h-4 w-4" />
                            )}
                          </button>
                          <div className="min-w-0 flex-1">
                            <div
                              className={`text-sm font-semibold ${
                                g.status === 'completed' ? 'text-slate-500 line-through' : 'text-slate-100'
                              }`}
                            >
                              {g.title}
                            </div>
                            {parent && (
                              <div className="mt-0.5 truncate text-xs text-sky-300/80">
                                Linked to: {parent.title}
                              </div>
                            )}
                            {g.notes && <p className="mt-1 text-xs text-slate-400">{g.notes}</p>}
                            <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                              <StarPill stars={g.defaultStars} />
                              <span className="font-mono">{g.defaultMinutes}m</span>
                              <span className="font-mono">{g.defaultChunks}c</span>
                              <span className="capitalize">{Object.keys(g.skillWeights).join(', ')}</span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => deleteGoal(g.id)}
                            aria-label={`Delete ${g.title}`}
                            className="p-1 text-slate-500 hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
