import { NavLink, Outlet } from 'react-router';
import {
  Award,
  CalendarRange,
  Flame,
  LogOut,
  PlayCircle,
  ShieldAlert,
  Trophy,
  User,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useArise } from '../lib/context';
import { HunterRankBadge } from './RankBadge';

const NAV_ITEMS = [
  { to: '/', label: 'Today Map', icon: PlayCircle, end: true },
  { to: '/planner', label: 'Quest Planner', icon: CalendarRange },
  { to: '/results', label: 'Day Results', icon: Award },
  { to: '/profile', label: 'Hunter Profile', icon: User },
  { to: '/leaderboard', label: 'Global Ranks', icon: Trophy },
  { to: '/admin', label: 'Admin & Rework', icon: ShieldAlert },
];

export function AppShell() {
  const {
    profile,
    playerStats,
    activeDay,
    flags,
    mode,
    soundEnabled,
    toasts,
    toggleSound,
    dismissToast,
    signOut,
  } = useArise();
  const openFlags = flags.filter((f) => f.status === 'open').length;

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      {/* Left Rail */}
      <aside className="flex w-full shrink-0 flex-col border-b border-[#1a2640] bg-[#080d18] md:w-60 md:border-r md:border-b-0">
        <div className="flex items-center justify-between border-b border-[#1a2640] px-5 py-4">
          <div className="flex items-baseline gap-2.5">
            <span className="font-display text-2xl font-bold italic tracking-wider text-sky-300">ARISE</span>
            <span className="text-xs text-slate-500">{mode === 'supabase' ? 'Cloud' : 'Local'}</span>
          </div>
          <div className="flex items-center gap-2">
            {activeDay && (
              <span
                title="Day Map live"
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-950/60 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                Live
              </span>
            )}
            <button
              type="button"
              onClick={toggleSound}
              title={soundEnabled ? 'Mute hit-sounds' : 'Enable hit-sounds'}
              aria-label={soundEnabled ? 'Mute hit-sounds' : 'Enable hit-sounds'}
              className="rounded-md border border-[#1a2640] bg-[#0c1220] p-1.5 text-slate-400 transition hover:border-sky-400/50 hover:text-sky-200"
            >
              {soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        {/* Hunter Identity Summary */}
        <div className="border-b border-[#1a2640] px-5 py-4">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate font-semibold text-slate-100">{profile.displayName}</span>
            <HunterRankBadge rank={playerStats.hunterRank} size="sm" />
          </div>
          <div className="mt-3 flex items-baseline justify-between">
            <div>
              <div className="text-xs text-slate-400">Performance</div>
              <div className="font-display text-xl font-bold tabular-nums text-sky-300">
                {playerStats.totalPP.toFixed(1)} <span className="text-xs font-medium text-sky-400/80">PP</span>
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs text-slate-400">Streak</div>
              <div className="font-display flex items-center justify-end gap-1 text-lg font-bold tabular-nums text-amber-300">
                <Flame className="h-4 w-4" />
                {playerStats.streak}d
              </div>
            </div>
          </div>
          <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
            <span>Global #{playerStats.rankPosition}</span>
            <span className="tabular-nums">{playerStats.totalScore.toLocaleString()} pts</span>
          </div>
        </div>

        {/* Navigation */}
        <nav
          aria-label="Primary"
          className="flex flex-1 flex-row gap-1 overflow-x-auto px-3 py-3 md:flex-col md:overflow-visible"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `relative flex shrink-0 items-center justify-between rounded-md px-3 py-2 text-sm font-medium transition ${
                    isActive
                      ? 'bg-[#111a2e] text-sky-200 before:absolute before:inset-y-1.5 before:left-0 before:w-0.5 before:rounded-full before:bg-sky-400'
                      : 'text-slate-400 hover:bg-[#0c1220] hover:text-slate-200'
                  }`
                }
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.to === '/admin' && openFlags > 0 && (
                  <span className="rounded bg-rose-500/20 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-rose-300">
                    {openFlags}
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="hidden border-t border-[#1a2640] p-3 md:block">
          <button
            type="button"
            onClick={() => signOut()}
            className="flex w-full items-center justify-center gap-2 rounded-md border border-[#1a2640] bg-[#0c1220] px-3 py-2 text-xs font-medium text-slate-400 transition hover:border-slate-600 hover:text-slate-200"
          >
            <LogOut className="h-3.5 w-3.5" /> Switch account
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto px-4 py-6 sm:px-8 lg:px-10">
        <div className="mx-auto max-w-6xl">
          <Outlet />
        </div>
      </main>

      {/* Toast stack */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-full max-w-sm flex-col gap-2"
        >
          {toasts.map((t) => {
            const border =
              t.tone === 'success'
                ? 'border-emerald-500/50'
                : t.tone === 'warning'
                  ? 'border-amber-500/50'
                  : 'border-sky-500/45';
            return (
              <div
                key={t.id}
                className={`pointer-events-auto flex items-start justify-between gap-3 rounded-lg border bg-[#0c1220]/95 px-4 py-3 shadow-xl backdrop-blur ${border}`}
              >
                <div className="min-w-0">
                  <div className="font-display text-sm font-semibold text-slate-100">{t.title}</div>
                  {t.detail && <p className="mt-0.5 text-xs text-slate-400">{t.detail}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => dismissToast(t.id)}
                  aria-label="Dismiss notification"
                  className="rounded p-0.5 text-slate-500 hover:text-slate-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
