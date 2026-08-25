-- =============================================
-- Migration 001: RLS hardening
-- Run this in the Supabase SQL Editor.
--
-- WHY: the app ships the anon key in its JS bundle, so it is public. Every
-- authorisation decision must live in a policy; a client-side check like
-- `profile?.is_admin` only hides UI.
--
-- NOTE ON DRIFT: before this migration the live database did NOT match
-- supabase_setup.sql. Live already had correct `Admins can manage ...`
-- policies on gameweeks / gameweek_stats / gameweek_scores (added ad hoc in
-- the SQL editor, never synced back to the file). The file still showed
-- `using (true)` for those. Re-establishing the file as the source of truth
-- is half the point of this migration.
--
-- Actually closes (verified live via pg_policies):
--   1. profiles UPDATE was `using (auth.uid() = id)` with no column guard,
--      so any logged-in user could self-grant is_admin = true and take over
--      the admin panel. Fixed by removing the UPDATE policy entirely.
--   2. Every SELECT policy was `using (true)`, so the roster, manager names,
--      selections and standings were readable without logging in at all.
--      Fixed by requiring a session.
--
-- Also tidies: the three admin policies move from an inline EXISTS subquery
-- to the shared, `stable` public.is_admin() helper, and the own-row policies
-- get explicit WITH CHECK clauses rather than relying on Postgres reusing
-- USING.
--
-- Safe to re-run: every policy on the app tables is dropped and recreated.
-- Wrapped in a transaction, so a failure rolls back cleanly.
-- =============================================

-- ---------------------------------------------
-- PRE-FLIGHT: run this FIRST, on its own.
-- Admin writes are gated on profiles.is_admin, so if no row has that flag set
-- you will lock yourself out of the admin panel. This must return your row:
--
--   select id, display_name, is_admin from public.profiles where is_admin;
--
-- If it comes back empty, set the flag in the Supabase dashboard (Table
-- Editor -> profiles) before running the migration below.
-- ---------------------------------------------

begin;

-- ---------------------------------------------
-- Helper: is the calling user an admin?
--
-- SECURITY DEFINER so policies can read profiles.is_admin without being
-- subject to the profiles read policy. `search_path = ''` plus fully
-- qualified names prevents search_path hijacking.
-- ---------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.is_admin from public.profiles p where p.id = (select auth.uid())),
    false
  );
$$;

revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- ---------------------------------------------
-- Drop every existing policy on the app tables.
-- Done dynamically because the live database may have drifted from
-- supabase_setup.sql -- this guarantees the end state below is exact.
-- ---------------------------------------------
do $$
declare
  r record;
begin
  for r in
    select tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in (
        'players', 'profiles', 'gameweeks', 'selections',
        'gameweek_stats', 'gameweek_scores', 'user_chips'
      )
  loop
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

-- RLS must be on for the policies below to mean anything.
alter table public.players         enable row level security;
alter table public.profiles        enable row level security;
alter table public.gameweeks       enable row level security;
alter table public.selections      enable row level security;
alter table public.gameweek_stats  enable row level security;
alter table public.gameweek_scores enable row level security;
alter table public.user_chips      enable row level security;

-- ---------------------------------------------
-- READ: any logged-in user may read everything.
--
-- The app is a private tool for the team, and members legitimately see each
-- other's squads and scores. Requiring a session stops anyone who pulls the
-- anon key out of the bundle from scraping it while logged out.
--
-- Permissive policies OR together, so these keep cross-user reads working
-- alongside the narrower write policies further down.
-- ---------------------------------------------
create policy "read_players" on public.players
  for select using ((select auth.uid()) is not null);

create policy "read_profiles" on public.profiles
  for select using ((select auth.uid()) is not null);

create policy "read_gameweeks" on public.gameweeks
  for select using ((select auth.uid()) is not null);

create policy "read_selections" on public.selections
  for select using ((select auth.uid()) is not null);

create policy "read_gameweek_stats" on public.gameweek_stats
  for select using ((select auth.uid()) is not null);

create policy "read_gameweek_scores" on public.gameweek_scores
  for select using ((select auth.uid()) is not null);

create policy "read_user_chips" on public.user_chips
  for select using ((select auth.uid()) is not null);

-- ---------------------------------------------
-- WRITE: admin only.
-- Match stats, calculated scores and gameweek administration.
-- ---------------------------------------------
create policy "admin_write_gameweeks" on public.gameweeks
  for all using (public.is_admin()) with check (public.is_admin());

create policy "admin_write_gameweek_stats" on public.gameweek_stats
  for all using (public.is_admin()) with check (public.is_admin());

create policy "admin_write_gameweek_scores" on public.gameweek_scores
  for all using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------
-- WRITE: own rows only.
-- ---------------------------------------------
create policy "own_selections" on public.selections
  for all
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "own_chips_insert" on public.user_chips
  for insert with check ((select auth.uid()) = user_id);

create policy "own_chips_delete" on public.user_chips
  for delete using ((select auth.uid()) = user_id);

-- ---------------------------------------------
-- profiles: deliberately NO update policy.
--
-- Default-deny is what closes the is_admin escalation, and it costs nothing
-- because the app never updates a profile row. is_admin is granted from the
-- Supabase dashboard (service role, which bypasses RLS).
--
-- If display-name editing is ever added, it needs a narrow policy plus a
-- BEFORE UPDATE trigger rejecting changes to is_admin / total_points --
-- RLS alone cannot restrict which columns an update touches.
--
-- The insert policy is a fallback; signup normally inserts via the
-- handle_new_user() SECURITY DEFINER trigger.
-- ---------------------------------------------
create policy "insert_own_profile" on public.profiles
  for insert with check ((select auth.uid()) = id);

-- players has no write policy: default-deny. The roster is managed from the
-- Supabase dashboard.

commit;
