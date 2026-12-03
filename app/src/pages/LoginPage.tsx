import { useState } from 'react';
import { Play, Shield } from 'lucide-react';
import { useArise } from '../lib/context';
import { isSupabaseConfigured } from '../lib/supabase';

export function LoginPage() {
  const { enterLocalMode, signInSupabase, signUpSupabase, profile } = useArise();
  const [hunterName, setHunterName] = useState(profile.displayName);
  const [tab, setTab] = useState<'local' | 'cloud'>(isSupabaseConfigured ? 'cloud' : 'local');
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleCloudSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const msg = isSignUp
        ? await signUpSupabase(email, password, hunterName || 'Hunter')
        : await signInSupabase(email, password);
      if (msg) setError(msg);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="grid w-full max-w-4xl gap-8 lg:grid-cols-12 lg:items-center">
        {/* Left: Subject Hero */}
        <div className="space-y-5 lg:col-span-7">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#1a2640] bg-[#0c1220] px-3 py-1 text-xs text-sky-300">
            <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />
            Daily rhythm &amp; performance tracker
          </div>
          <h1 className="font-display text-4xl leading-tight font-bold italic tracking-wide text-slate-50 sm:text-5xl">
            ARISE
          </h1>
          <p className="max-w-xl text-base leading-relaxed text-slate-300">
            Play each waking day like a ranked osu! beatmap. Chain tasks together to hold your combo, verify real effort with challenge-coded photo proof, and climb the global bell curve from Rank E to National Hunter.
          </p>

          {/* Characteristic rhythm preview strip */}
          <div className="chamber-surface rounded-xl p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Sample Day Map</span>
              <span className="font-mono text-sky-300">★ 5.8 avg  +HR  Full Combo</span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                { title: 'Conditioning', stars: '6.5★', hit: '300', color: 'border-rose-400/60 bg-rose-950/35' },
                { title: 'Coding Sprint', stars: '6.2★', hit: '300', color: 'border-amber-400/60 bg-amber-950/35' },
                { title: 'Lunch Break', stars: 'Break', hit: 'Safe', color: 'border-slate-700 bg-[#080d18]' },
                { title: 'Read 20 Pages', stars: '3.5★', hit: '240', color: 'border-sky-400/60 bg-sky-950/35' },
              ].map((slot) => (
                <div key={slot.title} className={`min-w-0 rounded-md border p-2.5 ${slot.color}`}>
                  <div className="truncate text-xs font-semibold text-slate-100">{slot.title}</div>
                  <div className="mt-1 flex items-center justify-between font-mono text-[11px] text-slate-400">
                    <span>{slot.stars}</span>
                    <span className="text-sky-300">{slot.hit}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Entry Gate */}
        <div className="focal-stage rounded-2xl p-6 sm:p-7 lg:col-span-5">
          <div className="grid grid-cols-2 gap-1 rounded-lg border border-[#1a2640] bg-[#060911] p-1">
            <button
              type="button"
              onClick={() => setTab('local')}
              className={`rounded-md py-2 text-xs font-semibold transition ${
                tab === 'local' ? 'bg-[#111a2e] text-sky-200' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Local Mode
            </button>
            <button
              type="button"
              onClick={() => setTab('cloud')}
              className={`rounded-md py-2 text-xs font-semibold transition ${
                tab === 'cloud' ? 'bg-[#111a2e] text-sky-200' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Supabase Cloud
            </button>
          </div>

          {tab === 'local' ? (
            <div className="mt-6 space-y-4">
              <div>
                <label htmlFor="hunter-name" className="block text-xs font-medium text-slate-300">
                  Hunter display name
                </label>
                <input
                  id="hunter-name"
                  value={hunterName}
                  onChange={(e) => setHunterName(e.target.value)}
                  placeholder="Sung_Player"
                  className="mt-1.5 w-full rounded-lg border border-[#1a2640] bg-[#060911] px-3.5 py-2.5 text-sm text-slate-100"
                />
              </div>

              <p className="text-xs leading-relaxed text-slate-400">
                Runs offline on this PC with the full server scoring engine, perceptual photo hashing, 4 days of sample history, and a 22-player global curve.
              </p>

              <button
                type="button"
                onClick={() => enterLocalMode(hunterName)}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-sky-400 px-4 py-3 text-sm font-semibold text-slate-950 transition hover:bg-sky-300"
              >
                <Play className="h-4 w-4 fill-current" /> Enter ARISE
              </button>
            </div>
          ) : (
            <form onSubmit={handleCloudSubmit} className="mt-6 space-y-4">
              {!isSupabaseConfigured && (
                <div className="rounded-lg border border-amber-500/40 bg-amber-950/30 p-3 text-xs text-amber-200">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <Shield className="h-4 w-4" /> Cloud credentials not set
                  </div>
                  <p className="mt-1 text-amber-200/80">
                    Copy <code className="font-mono">app/.env.example</code> to <code className="font-mono">app/.env</code> and add your Supabase URL &amp; anon key.
                  </p>
                </div>
              )}

              {isSignUp && (
                <div>
                  <label htmlFor="cloud-name" className="block text-xs font-medium text-slate-300">
                    Display name
                  </label>
                  <input
                    id="cloud-name"
                    value={hunterName}
                    onChange={(e) => setHunterName(e.target.value)}
                    required
                    className="mt-1.5 w-full rounded-lg border border-[#1a2640] bg-[#060911] px-3.5 py-2 text-sm text-slate-100"
                  />
                </div>
              )}
              <div>
                <label htmlFor="cloud-email" className="block text-xs font-medium text-slate-300">
                  Email
                </label>
                <input
                  id="cloud-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="mt-1.5 w-full rounded-lg border border-[#1a2640] bg-[#060911] px-3.5 py-2 text-sm text-slate-100"
                />
              </div>
              <div>
                <label htmlFor="cloud-pass" className="block text-xs font-medium text-slate-300">
                  Password
                </label>
                <input
                  id="cloud-pass"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={6}
                  className="mt-1.5 w-full rounded-lg border border-[#1a2640] bg-[#060911] px-3.5 py-2 text-sm text-slate-100"
                />
              </div>

              {error && <p className="text-xs text-rose-400">{error}</p>}

              <button
                type="submit"
                disabled={busy || !isSupabaseConfigured}
                className="w-full rounded-lg bg-sky-400 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-sky-300 disabled:opacity-40"
              >
                {busy ? 'Signing in...' : isSignUp ? 'Create account' : 'Sign in'}
              </button>

              <button
                type="button"
                onClick={() => setIsSignUp((v) => !v)}
                className="w-full text-center text-xs text-sky-400 hover:underline"
              >
                {isSignUp ? 'Have an account? Sign in' : 'Need an account? Sign up'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
