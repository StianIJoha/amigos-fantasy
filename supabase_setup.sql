-- =============================================
-- AMIGOS FANTASY - Supabase Setup SQL
-- Run this in your Supabase SQL Editor
-- =============================================

-- Players table
create table players (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  position text not null check (position in ('GK', 'DEF', 'MID', 'FWD')),
  created_at timestamp with time zone default now()
);

-- Profiles table (extends Supabase auth.users)
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  is_admin boolean default false,
  total_points integer default 0,
  created_at timestamp with time zone default now()
);

-- Gameweeks table
create table gameweeks (
  id uuid primary key default gen_random_uuid(),
  number integer not null unique,
  label text not null,
  is_active boolean default false,
  stats_locked boolean default false,
  deadline timestamp with time zone,
  opponent text,
  goals_for integer,
  goals_against integer,
  is_home boolean default true,
  created_at timestamp with time zone default now()
);

-- User selections per gameweek (8 players, 5 starters, 1 captain)
create table selections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references profiles(id) on delete cascade,
  gameweek_id uuid references gameweeks(id) on delete cascade,
  player_id uuid references players(id) on delete cascade,
  is_starter boolean default false,
  is_captain boolean default false,
  bench_order integer,
  created_at timestamp with time zone default now(),
  unique(user_id, gameweek_id, player_id)
);

-- Gameweek stats per player (entered by admin)
create table gameweek_stats (
  id uuid primary key default gen_random_uuid(),
  gameweek_id uuid references gameweeks(id) on delete cascade,
  player_id uuid references players(id) on delete cascade,
  minutes_played integer default 0,
  goals integer default 0,
  penalties integer default 0,
  penalties_missed integer default 0,
  position_override text check (position_override in ('GK', 'DEF', 'MID', 'FWD')),
  assists integer default 0,
  clean_sheet boolean default false,
  yellow_cards integer default 0,
  red_cards integer default 0,
  penalty_saves integer default 0,
  is_motm boolean default false,
  points_calculated integer default 0,
  created_at timestamp with time zone default now(),
  unique(gameweek_id, player_id)
);

-- Gameweek scores per user (calculated after stats entry)
create table gameweek_scores (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references profiles(id) on delete cascade,
  gameweek_id uuid references gameweeks(id) on delete cascade,
  points integer default 0,
  excluded_from_standings boolean not null default false,
  created_at timestamp with time zone default now(),
  unique(user_id, gameweek_id)
);

create table user_chips (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) not null,
  chip_name text not null,
  gameweek_id uuid references gameweeks(id) not null,
  created_at timestamp with time zone default now(),
  unique(user_id, chip_name),
  constraint unique_user_gameweek unique(user_id, gameweek_id)
);

-- =============================================
-- SEED PLAYERS
-- =============================================
insert into players (name, position) values
  ('Mathias Bjertnes', 'GK'),
  ('Joakim Heiestad', 'DEF'),
  ('Kasper Lund', 'DEF'),
  ('Kristian Bye', 'DEF'),
  ('Markus Breiby', 'DEF'),
  ('Markus Johan Langset', 'DEF'),
  ('Mathias Instanes', 'DEF'),
  ('Erlend Stensrud', 'MID'),
  ('Samuel Wennerberg', 'MID'),
  ('Sander Schøld', 'MID'),
  ('Sivert Stensrud', 'MID'),
  ('Vilhelm Hægeland', 'MID'),
  ('Andreas Ermesjø', 'FWD'),
  ('Jacob Wenneberg', 'FWD'),
  ('Noel Hegertun', 'FWD'),
  ('Philip Skaar', 'FWD'),
  ('Samuel Ellingsen', 'FWD'),
  ('Simon Aardal', 'FWD'),
  ('Stian Ilebekk Johansen', 'FWD'),
  ('Trym Drabløs', 'FWD');

-- =============================================
-- SEED FIRST GAMEWEEK
-- =============================================
insert into gameweeks (number, label, is_active) values (1, 'Gameweek 1', true);

-- =============================================
-- ROW LEVEL SECURITY
-- =============================================
alter table profiles enable row level security;
alter table selections enable row level security;
alter table gameweek_stats enable row level security;
alter table gameweek_scores enable row level security;
alter table players enable row level security;
alter table gameweeks enable row level security;
alter table user_chips enable row level security;

-- Players: everyone can read
create policy "Anyone can read players" on players for select using (true);

-- Gameweeks: everyone can read
create policy "Anyone can read gameweeks" on gameweeks for select using (true);

-- Profiles: users can read all, update own
create policy "Anyone can read profiles" on profiles for select using (true);
create policy "Users can update own profile" on profiles for update using (auth.uid() = id);
create policy "Users can insert own profile" on profiles for insert with check (auth.uid() = id);

-- Selections: users can read all, manage own
create policy "Anyone can read selections" on selections for select using (true);
create policy "Users can manage own selections" on selections for all using (auth.uid() = user_id);

-- Gameweek stats: everyone can read, only admin can write (handled in app)
create policy "Anyone can read stats" on gameweek_stats for select using (true);
create policy "Anyone can manage stats" on gameweek_stats for all using (true);

-- Gameweek scores: everyone can read, app manages writes
create policy "Anyone can read scores" on gameweek_scores for select using (true);
create policy "Anyone can manage scores" on gameweek_scores for all using (true);

-- User chips: all authenticated users can read (needed for score calculation), own for write
create policy "Authenticated users can read all chips" on user_chips for select using (auth.role() = 'authenticated');
create policy "Users can insert own chips" on user_chips for insert with check (auth.uid() = user_id);
create policy "Users can delete own chips" on user_chips for delete using (auth.uid() = user_id);

-- Admin can manage gameweeks
create policy "Anyone can manage gameweeks" on gameweeks for all using (true);

-- =============================================
-- FUNCTION: Auto-create profile on signup
-- =============================================
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)));
  return new;
end;
$$ language plpgsql security definer;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- =============================================
-- FUNCTION: Carry over selections for users who didn't pick
-- Uses SECURITY DEFINER to bypass RLS (admin writes on behalf of other users)
-- =============================================
create or replace function carry_over_missing_selections(current_gw_id uuid)
returns void
language plpgsql
security definer
as $$
declare
  prev_gw_id uuid;
begin
  select id into prev_gw_id
  from gameweeks
  where number < (select number from gameweeks where id = current_gw_id)
  order by number desc
  limit 1;

  if prev_gw_id is null then
    return;
  end if;

  insert into selections (user_id, gameweek_id, player_id, is_starter, is_captain, bench_order)
  select
    s.user_id,
    current_gw_id,
    s.player_id,
    s.is_starter,
    s.is_captain,
    s.bench_order
  from selections s
  where s.gameweek_id = prev_gw_id
    and s.user_id not in (
      select distinct user_id from selections where gameweek_id = current_gw_id
    )
  on conflict (user_id, gameweek_id, player_id) do nothing;
end;
$$;
