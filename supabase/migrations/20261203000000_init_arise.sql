-- ARISE initial schema (v1)
-- Built for server-side scoring and lossless PP reworks:
-- raw inputs (day_maps, tasks, task_events, breaks, submissions, proofs, ai_evaluations)
-- are kept immutable/auditable, while scores (task_scores, day_scores, player_stats)
-- are derived per pp_version.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. Profiles
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'Hunter',
  country text not null default 'GLOBAL',
  timezone text not null default 'UTC',
  sleep_goal_hours numeric(4,2) not null default 8.0 check (sleep_goal_hours between 4 and 12),
  trust_score numeric(4,3) not null default 1.0 check (trust_score between 0 and 1),
  role text not null default 'player' check (role in ('player', 'admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1), 'Hunter')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- 2. Planning hierarchy: Yearly -> Monthly -> Weekly goals
-- ---------------------------------------------------------------------------
create table if not exists public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  parent_id uuid references public.goals (id) on delete set null,
  horizon text not null check (horizon in ('yearly', 'monthly', 'weekly')),
  title text not null,
  notes text not null default '',
  skill_weights jsonb not null default '{"mental": 1}'::jsonb,
  default_stars numeric(3,1) not null default 3.5 check (default_stars between 1 and 10),
  default_minutes int not null default 45 check (default_minutes between 5 and 480),
  default_chunks int not null default 1 check (default_chunks between 1 and 20),
  status text not null default 'active' check (status in ('active', 'completed', 'archived')),
  created_at timestamptz not null default now()
);

create index if not exists idx_goals_user_horizon on public.goals (user_id, horizon);

-- ---------------------------------------------------------------------------
-- 3. Ranked Task Catalog (admin curated / promoted tasks)
-- ---------------------------------------------------------------------------
create table if not exists public.task_catalog (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  title text not null,
  description text not null default '',
  category text not null default 'general',
  stars numeric(3,1) not null check (stars between 1 and 10),
  estimated_minutes int not null check (estimated_minutes between 1 and 480),
  default_chunks int not null default 1 check (default_chunks between 1 and 20),
  skill_weights jsonb not null,
  proof_type text not null default 'photo' check (proof_type in ('none', 'photo', 'before_after')),
  proof_instructions text not null default 'Include today''s challenge code written on paper in the photo.',
  is_active boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 4. Day Maps (Wake up -> Sleep)
-- ---------------------------------------------------------------------------
create table if not exists public.day_maps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  wake_at timestamptz not null default now(),
  sleep_at timestamptz,
  sleep_hours numeric(4,2) check (sleep_hours is null or (sleep_hours between 0 and 24)),
  sleep_goal_hours numeric(4,2) not null default 8.0,
  mods text[] not null default '{}',
  status text not null default 'active' check (status in ('planning', 'active', 'finished')),
  created_at timestamptz not null default now()
);

create index if not exists idx_day_maps_user_wake on public.day_maps (user_id, wake_at desc);

-- ---------------------------------------------------------------------------
-- 5. Tasks inside a Day Map (planned or sudden; ranked or custom)
-- ---------------------------------------------------------------------------
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  day_map_id uuid not null references public.day_maps (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  catalog_id uuid references public.task_catalog (id) on delete set null,
  goal_id uuid references public.goals (id) on delete set null,
  title text not null,
  origin text not null default 'planned' check (origin in ('planned', 'sudden')),
  ranked boolean not null default false,
  stars numeric(3,1) not null default 3.0 check (stars between 1 and 10),
  estimated_minutes int not null default 30 check (estimated_minutes between 1 and 480),
  chunks int not null default 1 check (chunks between 1 and 20),
  completed_chunks int not null default 0 check (completed_chunks >= 0),
  skill_weights jsonb not null default '{"mental": 1}'::jsonb,
  proof_type text not null default 'photo' check (proof_type in ('none', 'photo', 'before_after')),
  sort_order int not null default 0,
  status text not null default 'pending' check (status in ('pending', 'in_progress', 'completed', 'skipped')),
  created_at timestamptz not null default now()
);

create index if not exists idx_tasks_day_map on public.tasks (day_map_id, sort_order);

-- ---------------------------------------------------------------------------
-- 6. Live timer events & Planned breaks
-- ---------------------------------------------------------------------------
create table if not exists public.task_events (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  event_type text not null check (event_type in ('start', 'pause', 'stop')),
  occurred_at timestamptz not null default now()
);

create index if not exists idx_task_events_task on public.task_events (task_id, occurred_at);

create table if not exists public.breaks (
  id uuid primary key default gen_random_uuid(),
  day_map_id uuid not null references public.day_maps (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  label text not null default 'Break',
  start_at timestamptz not null default now(),
  end_at timestamptz
);

create index if not exists idx_breaks_day_map on public.breaks (day_map_id, start_at);

-- ---------------------------------------------------------------------------
-- 7. Submissions, Proofs & AI Evaluations (immutable evidence for PP reworks)
-- ---------------------------------------------------------------------------
create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null unique references public.tasks (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  completion numeric(4,3) not null check (completion between 0 and 1),
  manual_minutes int check (manual_minutes is null or manual_minutes between 0 and 960),
  notes text not null default '',
  challenge_code text not null default '',
  completed_at timestamptz not null default now()
);

create table if not exists public.proofs (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.submissions (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null default 'single' check (kind in ('single', 'before', 'after')),
  storage_path text not null,
  phash text not null,
  deleted_after_verify boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_proofs_phash on public.proofs (phash);

create table if not exists public.ai_evaluations (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.submissions (id) on delete cascade,
  model text not null,
  prompt_version text not null default 'v1',
  stars_estimate numeric(3,1),
  quality numeric(4,3) not null check (quality between 0.5 and 1),
  proof_accepted boolean not null default false,
  code_verified boolean not null default false,
  suspicion_score numeric(4,3) not null default 0 check (suspicion_score between 0 and 1),
  reasoning text not null default '',
  raw_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_ai_eval_submission on public.ai_evaluations (submission_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 8. Versioned Scoring Tables (Derived — safe to recompute during PP reworks)
-- ---------------------------------------------------------------------------
create table if not exists public.pp_versions (
  version text primary key,
  is_active boolean not null default false,
  notes text not null default '',
  created_at timestamptz not null default now()
);

insert into public.pp_versions (version, is_active, notes)
values ('v1', true, 'Initial ARISE scoring formula (osu! Score/PP split + combo grace)')
on conflict (version) do nothing;

create table if not exists public.task_scores (
  submission_id uuid not null references public.submissions (id) on delete cascade,
  pp_version text not null references public.pp_versions (version) on delete cascade,
  judgement text not null check (judgement in ('perfect', 'good', 'meh', 'skipped')),
  accuracy numeric(5,4) not null,
  hits int not null,
  pp numeric(10,2) not null,
  score bigint not null,
  factors jsonb not null default '{}'::jsonb,
  computed_at timestamptz not null default now(),
  primary key (submission_id, pp_version)
);

create table if not exists public.day_scores (
  day_map_id uuid not null references public.day_maps (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  pp_version text not null references public.pp_versions (version) on delete cascade,
  pp numeric(10,2) not null,
  score bigint not null,
  accuracy numeric(5,4) not null,
  grade text not null check (grade in ('SS', 'S', 'A', 'B', 'C', 'D')),
  max_combo int not null,
  possible_combo int not null,
  combo_breaks int not null,
  full_combo boolean not null,
  focus_density numeric(4,3) not null,
  productive_minutes int not null,
  awake_minutes int not null,
  sleep_goal_met boolean,
  counts jsonb not null default '{}'::jsonb,
  skill_pp jsonb not null default '{}'::jsonb,
  factors jsonb not null default '{}'::jsonb,
  computed_at timestamptz not null default now(),
  primary key (day_map_id, pp_version)
);

create index if not exists idx_day_scores_user_pp on public.day_scores (user_id, pp_version, pp desc);

create table if not exists public.player_stats (
  user_id uuid not null references public.profiles (id) on delete cascade,
  pp_version text not null references public.pp_versions (version) on delete cascade,
  total_pp numeric(12,2) not null default 0,
  total_score bigint not null default 0,
  skill_pp jsonb not null default '{"physical":0,"mental":0,"academic":0,"life":0,"social":0}'::jsonb,
  streak int not null default 0,
  best_streak int not null default 0,
  active_days int not null default 0,
  percentile numeric(6,5) not null default 0,
  rank_position int,
  hunter_rank text not null default 'E' check (hunter_rank in ('E', 'D', 'C', 'B', 'A', 'S', 'National')),
  updated_at timestamptz not null default now(),
  primary key (user_id, pp_version)
);

create index if not exists idx_player_stats_leaderboard on public.player_stats (pp_version, total_pp desc);

-- ---------------------------------------------------------------------------
-- 9. Anti-cheat Flags & Admin Reviews
-- ---------------------------------------------------------------------------
create table if not exists public.flags (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  submission_id uuid references public.submissions (id) on delete set null,
  reason text not null,
  severity text not null default 'medium' check (severity in ('low', 'medium', 'high')),
  details jsonb not null default '{}'::jsonb,
  status text not null default 'open' check (status in ('open', 'dismissed', 'penalized', 'voided')),
  created_at timestamptz not null default now()
);

create table if not exists public.admin_reviews (
  id uuid primary key default gen_random_uuid(),
  flag_id uuid not null references public.flags (id) on delete cascade,
  admin_id uuid not null references public.profiles (id) on delete cascade,
  decision text not null check (decision in ('dismissed', 'penalized', 'voided')),
  trust_delta numeric(4,3) not null default 0,
  notes text not null default '',
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 10. Helper: is_admin()
-- ---------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

-- ---------------------------------------------------------------------------
-- 11. Row Level Security (RLS)
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.goals enable row level security;
alter table public.task_catalog enable row level security;
alter table public.day_maps enable row level security;
alter table public.tasks enable row level security;
alter table public.task_events enable row level security;
alter table public.breaks enable row level security;
alter table public.submissions enable row level security;
alter table public.proofs enable row level security;
alter table public.ai_evaluations enable row level security;
alter table public.pp_versions enable row level security;
alter table public.task_scores enable row level security;
alter table public.day_scores enable row level security;
alter table public.player_stats enable row level security;
alter table public.flags enable row level security;
alter table public.admin_reviews enable row level security;

-- Profiles: public read (for leaderboard), self update (cannot escalate role/trust)
create policy "profiles_select_all" on public.profiles for select using (true);
create policy "profiles_update_self" on public.profiles for update
  using (auth.uid() = id)
  with check (
    auth.uid() = id
    and role = (select role from public.profiles where id = auth.uid())
    and trust_score = (select trust_score from public.profiles where id = auth.uid())
  );

-- Goals: owner only
create policy "goals_own" on public.goals for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Task catalog: public read, admin write
create policy "catalog_select_all" on public.task_catalog for select using (true);
create policy "catalog_admin_all" on public.task_catalog for all
  using (public.is_admin())
  with check (public.is_admin());

-- Day maps, tasks, task_events, breaks, submissions, proofs: owner read/write, admin read
create policy "day_maps_own" on public.day_maps for all
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id);

create policy "tasks_own" on public.tasks for all
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id);

create policy "task_events_own" on public.task_events for all
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id);

create policy "breaks_own" on public.breaks for all
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id);

create policy "submissions_own" on public.submissions for all
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id);

create policy "proofs_own" on public.proofs for all
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id);

-- AI evaluations & scores: read-only for clients (written by Edge Functions using service role)
create policy "ai_eval_select_own" on public.ai_evaluations for select
  using (
    public.is_admin()
    or exists (
      select 1 from public.submissions s where s.id = submission_id and s.user_id = auth.uid()
    )
  );

create policy "pp_versions_select_all" on public.pp_versions for select using (true);

create policy "task_scores_select_own" on public.task_scores for select
  using (
    public.is_admin()
    or exists (
      select 1 from public.submissions s where s.id = submission_id and s.user_id = auth.uid()
    )
  );

create policy "day_scores_select_all" on public.day_scores for select using (true);
create policy "player_stats_select_all" on public.player_stats for select using (true);

-- Flags & admin reviews: admin only
create policy "flags_admin" on public.flags for all
  using (public.is_admin())
  with check (public.is_admin());

create policy "admin_reviews_admin" on public.admin_reviews for all
  using (public.is_admin())
  with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- 12. Storage bucket for proof photos
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('proofs', 'proofs', false)
on conflict (id) do nothing;

create policy "proofs_bucket_upload_own" on storage.objects for insert
  with check (
    bucket_id = 'proofs'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

create policy "proofs_bucket_read_own_or_admin" on storage.objects for select
  using (
    bucket_id = 'proofs'
    and (auth.uid()::text = (storage.foldername(name))[1] or public.is_admin())
  );

-- ---------------------------------------------------------------------------
-- 13. Seed Ranked Task Catalog
-- ---------------------------------------------------------------------------
insert into public.task_catalog
  (slug, title, description, category, stars, estimated_minutes, default_chunks, skill_weights, proof_type, proof_instructions)
values
  (
    'system-daily-quest',
    '[SYSTEM] Daily Strength Conditioning',
    'Solo Leveling inspired conditioning: 50 pushups, 50 situps, 50 squats, and a 3 km run (or scaled beginner set).',
    'System Quest',
    6.5, 45, 4,
    '{"physical": 0.8, "mental": 0.2}'::jsonb,
    'photo',
    'Photo of workout tracker / sweaty selfie holding paper with today''s challenge code.'
  ),
  (
    'pushups-50',
    '50 Push-Ups (Clean Form)',
    'Complete 50 full-range push-ups split into sets as needed.',
    'Physical',
    4.0, 15, 2,
    '{"physical": 0.9, "mental": 0.1}'::jsonb,
    'photo',
    'Post-set photo with challenge code written on paper.'
  ),
  (
    'deep-study-block',
    'Deep Academic Study Block (60m)',
    'Distraction-free study session with active recall notes or problem sets.',
    'Academic',
    5.5, 60, 2,
    '{"academic": 0.8, "mental": 0.2}'::jsonb,
    'before_after',
    'Before: blank page/desk + code. After: completed notes/solved problems + code.'
  ),
  (
    'read-20-pages',
    'Read 20 Pages (Non-Fiction / Textbook)',
    'Read 20 pages and write 3 key takeaway bullets.',
    'Academic',
    3.5, 30, 1,
    '{"academic": 0.6, "mental": 0.4}'::jsonb,
    'photo',
    'Photo of book page + handwritten 3-bullet summary + challenge code.'
  ),
  (
    'room-reset',
    'Full Room Reset & Tidy',
    'Make bed, clear desk, put away clothes, take out trash.',
    'Life Maintenance',
    3.0, 25, 2,
    '{"life": 0.9, "mental": 0.1}'::jsonb,
    'before_after',
    'Before & after photos from the same camera angle with the challenge code visible.'
  ),
  (
    'meditation-15',
    'Focused Meditation (15m)',
    '15 minutes of breathwork or mindfulness with zero phone checking.',
    'Mental',
    2.8, 15, 1,
    '{"mental": 1.0}'::jsonb,
    'photo',
    'Screenshot/photo of timer completion with challenge code.'
  ),
  (
    'coding-practice',
    'Focused Coding / Project Sprint (90m)',
    'Ship a concrete feature, bug fix, or solve 3 algorithm problems.',
    'Academic',
    6.2, 90, 3,
    '{"academic": 0.7, "mental": 0.3}'::jsonb,
    'photo',
    'Photo of screen showing git diff / completed tests with challenge code on paper.'
  ),
  (
    'cook-healthy-meal',
    'Cook a Balanced Meal From Scratch',
    'Prep, cook, and wash dishes afterwards.',
    'Life Maintenance',
    4.2, 45, 2,
    '{"life": 0.7, "physical": 0.3}'::jsonb,
    'before_after',
    'Before (raw ingredients) and After (plated meal + clean counter) with challenge code.'
  ),
  (
    'social-outreach',
    'Meaningful Social Check-In / Meetup',
    'Call or meet a friend/family member, or attend a study/hobby group.',
    'Social',
    3.8, 30, 1,
    '{"social": 0.85, "mental": 0.15}'::jsonb,
    'none',
    'Honor system or optional selfie/call duration screenshot.'
  ),
  (
    'cardio-5k',
    '5 km Run / Brisk Endurance Session',
    'Complete 5 km outdoors or on a treadmill.',
    'Physical',
    6.8, 35, 2,
    '{"physical": 0.85, "mental": 0.15}'::jsonb,
    'photo',
    'Photo of running watch/app summary next to handwritten challenge code.'
  )
on conflict (slug) do nothing;
