-- ============================================================================
-- CrickEye Multi-Tenant Academy & Coach Dashboard Schema Migration
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. Academies Table (Tenant Entity)
create table if not exists public.academies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text unique not null,
  slug text unique,
  logo_url text,
  address text,
  created_at timestamp with time zone default now()
);

-- Seed default academy if none exists
insert into public.academies (name, code, slug)
values ('Apex National Cricket Academy', 'APEX-CRIC', 'apex-academy')
on conflict (code) do nothing;

-- 2. Extend Profiles for Academy Membership & Cricket Credentials
alter table public.profiles add column if not exists academy_id uuid references public.academies(id) on delete set null;
alter table public.profiles add column if not exists batting_style text default 'RHB' check (batting_style in ('RHB', 'LHB'));
alter table public.profiles add column if not exists bowling_style text default 'Right-arm medium';
alter table public.profiles add column if not exists playing_role text default 'Batsman' check (playing_role in ('Batsman', 'Bowler', 'All-rounder', 'Wicketkeeper'));
alter table public.profiles add column if not exists avatar_url text;
alter table public.profiles add column if not exists phone text;
alter table public.profiles add column if not exists player_number integer;

create index if not exists profiles_academy_idx on public.profiles (academy_id, role);

-- 3. Extend Sessions for Academy & Coach Association
alter table public.sessions add column if not exists academy_id uuid references public.academies(id) on delete set null;
alter table public.sessions add column if not exists coach_id uuid references public.profiles(id) on delete set null;

create index if not exists sessions_academy_user_idx on public.sessions (academy_id, user_id, created_at desc);

-- 4. Private Coaching Remarks & Drill Assignments
create table if not exists public.coach_notes (
  id uuid primary key default gen_random_uuid(),
  academy_id uuid references public.academies(id) on delete cascade,
  coach_id uuid not null references public.profiles(id) on delete cascade,
  player_id uuid not null references public.profiles(id) on delete cascade,
  session_id uuid references public.sessions(id) on delete set null,
  note text not null,
  is_private boolean not null default true,
  created_at timestamp with time zone default now()
);

create index if not exists coach_notes_player_idx on public.coach_notes (player_id, created_at desc);

-- 5. Player Training Goals Assigned by Coach
create table if not exists public.training_goals (
  id uuid primary key default gen_random_uuid(),
  academy_id uuid references public.academies(id) on delete cascade,
  coach_id uuid not null references public.profiles(id) on delete cascade,
  player_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  description text,
  target_metric text,
  target_value numeric,
  status text not null default 'active' check (status in ('active', 'completed', 'paused', 'cancelled')),
  created_at timestamp with time zone default now()
);

create index if not exists training_goals_player_idx on public.training_goals (player_id, status);

-- 6. Helper Function: Get Coach Academy ID
create or replace function public.get_user_academy_id(uid uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select p.academy_id
  from public.profiles p
  where p.id = uid
  limit 1;
$$;

grant execute on function public.get_user_academy_id(uuid) to authenticated;

-- 7. Data API Grants
grant select, insert, update on public.academies to authenticated;
grant select, insert, update, delete on public.academies to service_role;

grant select, insert, update, delete on public.coach_notes to authenticated;
grant select, insert, update, delete on public.coach_notes to service_role;

grant select, insert, update, delete on public.training_goals to authenticated;
grant select, insert, update, delete on public.training_goals to service_role;

-- 8. Row Level Security Policies
alter table public.academies enable row level security;
alter table public.coach_notes enable row level security;
alter table public.training_goals enable row level security;

-- Academies: Authenticated users can read academies
drop policy if exists "academies_select_authenticated" on public.academies;
create policy "academies_select_authenticated"
  on public.academies for select
  to authenticated
  using (true);

-- Coach Notes RLS: Coaches can view all notes in their academy; players can only view non-private notes for themselves
drop policy if exists "coach_notes_select_policy" on public.coach_notes;
create policy "coach_notes_select_policy"
  on public.coach_notes for select
  to authenticated
  using (
    (public.is_coach(auth.uid()) and (academy_id is null or academy_id = public.get_user_academy_id(auth.uid())))
    or (auth.uid() = player_id and is_private = false)
  );

drop policy if exists "coach_notes_insert_policy" on public.coach_notes;
create policy "coach_notes_insert_policy"
  on public.coach_notes for insert
  to authenticated
  with check (
    public.is_coach(auth.uid())
  );

-- Training Goals RLS: Coaches and assigned players can view goals
drop policy if exists "training_goals_select_policy" on public.training_goals;
create policy "training_goals_select_policy"
  on public.training_goals for select
  to authenticated
  using (
    (public.is_coach(auth.uid()) and (academy_id is null or academy_id = public.get_user_academy_id(auth.uid())))
    or (auth.uid() = player_id)
  );

drop policy if exists "training_goals_insert_policy" on public.training_goals;
create policy "training_goals_insert_policy"
  on public.training_goals for insert
  to authenticated
  with check (
    public.is_coach(auth.uid())
  );

drop policy if exists "training_goals_update_policy" on public.training_goals;
create policy "training_goals_update_policy"
  on public.training_goals for update
  to authenticated
  using (
    public.is_coach(auth.uid()) or auth.uid() = player_id
  );

