# ARISE (Prototype)

A Windows desktop & web productivity game inspired by **osu!** and **Solo Leveling**. Each day is a ranked "beatmap" from Wake-Up to Sleep: tasks are the notes, procrastinating breaks your **combo**, **Score** rewards unbroken consistency, **PP** rewards difficulty and quality (weighted across your **Top 100 days**), and a global leaderboard shows your rarity on a **normal distribution bell curve** with **Hunter Ranks (E → S / National)**.

---

## Highlights

- **osu! Gameplay Mods (`+HR`, `+DT`, `+SD`, `+NF`)**: Optional day modifiers with real risk/reward rules (10-minute strict grace on Hard Rock, 85% speed target on Double Time, 50% PP penalty if combo breaks on Sudden Death, or recovery mode on No Fail) and live FC PP estimation before you start the day.
- **Tappable Chunk Hit-Circles & Web Audio Hit-Sounds**: Tap individual chunks live while working to increment your combo and preview score with percussive hit-clap audio (toggleable in the sidebar).
- **Beatmap Timeline Track**: Live horizontal scrubber from Wake to Sleep showing work blocks, striped break sections, hit notes (`300` / `240` / `150`), and any procrastination combo-break strikes.
- **Fast Proof Capture & Anti-Cheat**: Upload photos, snap directly from your **PC webcam** with the Challenge Code overlaid, or press **`Ctrl+V`** to paste screenshots; client-side JPEG compression + **64-bit dHash perceptual hashing** catches reused photos across tasks.
- **Per-Skill Bell Curve & Hunter Dossier**: Filter the global leaderboard and normal distribution curve by `Overall`, `Physical`, `Mental`, `Academic`, `Life`, or `Social`; track your 5-skill radar, daily PP progression chart, Top 100 weighted plays, and unlockable Hunter Medals.
- **Lossless PP Reworks**: Raw events + AI evaluations are stored separately from derived scores; preview parameter tweaks in the in-app **PP Rework Simulator** or run `scripts/recalc-pp.ts` against Supabase without re-calling Gemini.

---

## Project layout

```
rafay/
├── app/                                 # Tauri 2 + React + TypeScript + Tailwind desktop/web app
│   ├── src/
│   │   ├── pages/                       # Login, Today Map, Quest Planner, Results, Profile, Leaderboard, Admin
│   │   ├── components/                  # AppShell, DayTimelineTrack, Rank/Grade/Mod badges, TaskCompletionModal
│   │   └── lib/                         # Context & store, Web Audio sfx, medals, dHash image proof, seed data
│   ├── e2e/verify-app.mjs               # Headless Playwright E2E test & visual screenshot runner
│   └── src-tauri/                       # Tauri 2 Windows desktop shell (.exe / .msi)
├── supabase/
│   ├── migrations/                      # Complete Postgres schema, RLS policies, storage bucket & catalog seed
│   └── functions/
│       ├── _shared/scoring/             # Versioned pure-TS scoring engine (shared by server, client & rework script)
│       ├── evaluate-submission/         # Gemini Flash photo & custom task verifier + anti-cheat hash check
│       ├── finish-day/                  # Server-side day closing, Top 100 PP & global bell-curve recalculation
│       └── admin-action/                # Admin flag resolution & custom-to-ranked task promotion
└── scripts/
    └── recalc-pp.ts                     # Offline/local PP rework runner (no extra Gemini API cost)
```

---

## 1. Run right now (Local Mode — zero setup)

```powershell
cd app
npm run dev
```

Open `http://localhost:1420` and click **Enter ARISE**.

Run tests and checks anytime:

```powershell
cd app
npm run test:scoring   # 13 unit tests on the shared scoring engine
npm run lint           # oxlint static analysis
npm run test:e2e       # headless Playwright E2E verification across all screens
```

---

## 2. Connect Supabase + Google Gemini (Free Tier)

1. Create a free project at [supabase.com](https://supabase.com).
2. Run the SQL in `supabase/migrations/20261203000000_init_arise.sql` inside the Supabase **SQL Editor** (or push via `npx supabase db push`).
3. Create a free Gemini API key in [Google AI Studio](https://aistudio.google.com/).
4. Deploy the Edge Functions and set your Gemini secret:
   ```powershell
   npx supabase login
   npx supabase link --project-ref YOUR_PROJECT_REF
   npx supabase secrets set GEMINI_API_KEY=YOUR_GEMINI_KEY
   npx supabase functions deploy evaluate-submission
   npx supabase functions deploy finish-day
   npx supabase functions deploy admin-action
   ```
5. Copy `app/.env.example` → `app/.env` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
6. Make yourself an admin in SQL Editor:
   ```sql
   update public.profiles set role = 'admin' where id = 'YOUR_USER_UUID';
   ```

---

## 3. Run a PP Rework (without re-calling Gemini)

1. Add a new config (e.g. `V2`) in `supabase/functions/_shared/scoring/config.ts` and register it in `CONFIGS`.
2. Preview ranking changes locally first:
   ```powershell
   $env:SUPABASE_URL="https://YOUR_PROJECT.supabase.co"
   $env:SUPABASE_SERVICE_ROLE_KEY="YOUR_SERVICE_ROLE_KEY"
   node scripts/recalc-pp.ts --version v2 --dry-run
   ```
3. Persist and activate when happy:
   ```powershell
   node scripts/recalc-pp.ts --version v2 --activate
   ```

---

## 4. Build the native Windows `.exe` / `.msi` (Tauri)

Your machine already has Node.js and WebView2. To compile the Windows desktop binary:

1. Install **Rust**: `winget install Rustlang.Rustup` (then restart your terminal).
2. Open **Visual Studio Installer** → Modify *Visual Studio Community 2026* → check **Desktop development with C++**.
3. Run:
   ```powershell
   cd app
   npm run tauri dev     # live Windows desktop window
   npm run tauri build   # produces .exe and .msi installers in app/src-tauri/target/release/bundle/
   ```
