# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev      # Vite dev server
npm run build    # Production build
npm run preview  # Preview production build
```

No test suite. No linter configured.

## Stack

- **Frontend:** React 18 + Vite, vanilla CSS (`src/index.css`)
- **Backend:** Supabase (PostgreSQL, Auth, RLS, RPC functions)
- **Client:** `@supabase/supabase-js` via `src/lib/supabase.js` (anon key — RLS enforced)
- **Auth:** Supabase email/password; profile auto-created on signup via DB trigger
- **Env vars:** `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`

## Architecture

No router library — `App.jsx` drives page state with a `page` string (`'team' | 'leaderboard' | 'stats' | 'admin'`). No global state manager — auth state lives in `AuthContext`, everything else is local component state fetched fresh from Supabase on load.

```
src/
  lib/supabase.js        # Supabase client + POINTS_RULES + calculatePlayerPoints()
  components/
    AuthContext.jsx      # useAuth() → { user, profile, signIn, signUp, signOut }
    Nav.jsx
  pages/
    LoginPage.jsx
    TeamSelection.jsx    # Primary user page — squad/captain/chip management
    Leaderboard.jsx      # Standings + Team of the Gameweek (buildBestTeam)
    PlayerStats.jsx      # Season aggregate stats
    AdminStats.jsx       # Admin-only — enter stats, manage GWs, calculate scores
    ViewTeam.jsx         # Read-only team view, opened as modal from Leaderboard
```

Admin access is gated by `profile?.is_admin` (set manually in Supabase; not exposed in UI).

## Database Schema

| Table | Key columns |
|-------|-------------|
| `players` | `id`, `name`, `position` (GK/DEF/MID/FWD) |
| `profiles` | `id` (= auth.uid), `display_name`, `is_admin`, `total_points` |
| `gameweeks` | `id`, `number`, `label`, `is_active`, `deadline`, `opponent`, `goals_for`, `goals_against`, `is_home` |
| `selections` | `user_id`, `gameweek_id`, `player_id`, `is_starter`, `is_captain`, `bench_order` — unique(user_id, gameweek_id, player_id) |
| `gameweek_stats` | `gameweek_id`, `player_id`, `minutes_played`, `goals`, `penalties`, `penalties_missed`, `position_override` (nullable GK/DEF/MID/FWD), `assists`, `yellow_cards`, `red_cards`, `is_motm`, `penalty_saves`, `points_calculated` — unique(gameweek_id, player_id) |
| `gameweek_scores` | `user_id`, `gameweek_id`, `points`, `excluded_from_standings` — unique(user_id, gameweek_id) |
| `user_chips` | `user_id`, `chip_name`, `gameweek_id` — unique(user_id, chip_name), unique(user_id, gameweek_id) |

## Team Selection Rules

- Squad: 8 players (5 starters, 3 bench)
- Starters: min 1 DEF, min 1 MID, min 1 FWD; max 2 per outfield position; no GK requirement
- Captain: 1 required (2 if Double Captain chip active)
- Deadline: `gameweeks.deadline` — UI locks editing past this

## Scoring System (`calculateAllScores` in AdminStats.jsx)

Points are calculated by `calculatePlayerPoints(stats, position, goalsAgainst)` in `src/lib/supabase.js`:

| Event | Points |
|-------|--------|
| Any minutes | +1 |
| 60+ minutes | +1 |
| Goal (GK/DEF) | +6 |
| Goal (MID) | +5 |
| Goal (FWD) | +4 |
| Assist | +3 |
| Clean sheet (GK/DEF): `max(0, 4 - goals_against)` | 0–4 |
| Clean sheet (MID, 0 conceded) | +1 |
| MOTM | +2 |
| Yellow card | -1 |
| Red card | -2 |
| GK penalty save | +5 |
| Penalty missed (any position) | -2 |

Player scores are **not** floored — a player can finish a gameweek on negative points (e.g. red card + missed penalty, or a GK/DEF conceding many goals).

**Per-gameweek position override:** Admins can set `gameweek_stats.position_override` (the "Played" dropdown in stats entry) to score a player as a different position for that gameweek only — e.g. a registered FWD who played DEF earns DEF points (goal = +6, clean-sheet points, etc.). The effective position is `position_override ?? players.position`, applied only to point calculation. The player's registered `players.position` is unchanged, and **formation/auto-sub rules are unaffected** — squad limits, min-per-position, and auto-sub eligibility still use the registered positions the team was built with. Players also still display in their registered position everywhere (the override only changes the points value baked into `points_calculated`).

**Captain:** 2× points (3× with Triple Captain chip).

**Auto-sub logic (normal mode):** If a starter played 0 minutes, the first eligible bench player who played replaces them. GKs can only be replaced by GKs. Max 2 per outfield position enforced in the resulting lineup.

**Bench Boost chip:** All 8 players score; no auto-subs.

**Score calculation flow:**
1. Call RPC `carry_over_missing_selections(current_gw_id)` — copies previous GW selections for users who didn't pick (runs with `SECURITY DEFINER` to bypass RLS)
2. Fetch all selections + stats + chip usage for the GW
3. Score each user; apply chips and auto-subs
4. Upsert to `gameweek_scores`; recalculate `profiles.total_points`

## Chips

| Chip | Effect | Constraint |
|------|--------|------------|
| `triple_captain` | Captain scores 3× | Once per season |
| `double_captain` | 2 captains, both 2× | Once per season |
| `bench_boost` | All 8 players score | Once per season |

One chip per user per gameweek (`unique(user_id, gameweek_id)` on `user_chips`).

## Team of the Gameweek (`buildBestTeam` in Leaderboard.jsx)

Picks the optimal 5-player starting XI from all player stats in a gameweek:
1. Lock in best DEF, best MID, best FWD (mandatory minimums)
2. Fill remaining 2 slots greedily from highest scorers, max 2 per outfield position, GK unconstrained
3. Captain = highest scoring starter (doubled in total)

## Keeping Docs in Sync

After **any** change, update the relevant files before committing:

| Change type | Files to update |
|-------------|----------------|
| New feature / changed behaviour | `CLAUDE.md` (architecture/rules section) + `memory/project_amigos_fantasy.md` |
| DB schema change (new table, column, constraint, RPC) | `supabase_setup.sql` + `CLAUDE.md` schema table + `memory/project_amigos_fantasy.md` |
| Scoring rule change | `CLAUDE.md` scoring table + `src/lib/supabase.js` POINTS_RULES |
| New chip or team rule | `CLAUDE.md` chips/team section |

`supabase_setup.sql` is the source of truth for the DB schema — it should always reflect the current live schema including any RPC functions added via the Supabase SQL editor.

## RLS Notes

The Supabase client uses the anon key, which **ships in the JS bundle and is public**. Every authorisation decision must live in a Postgres RLS policy — a client-side check like `profile?.is_admin` only hides UI, it does not protect data. `supabase_setup.sql` holds the canonical policy set; `migrations/001_rls_hardening.sql` is the migration that established it.

The model:

| Table | Read | Write |
|-------|------|-------|
| `players` | logged-in | none (default-deny; managed in the Supabase dashboard) |
| `profiles` | logged-in | insert own only — **no update policy** |
| `gameweeks` | logged-in | admin only |
| `gameweek_stats` | logged-in | admin only |
| `gameweek_scores` | logged-in | admin only |
| `selections` | logged-in | own rows only |
| `user_chips` | logged-in | own rows only (insert/delete) |

Admin writes are gated by `public.is_admin()` — a `stable security definer` function with `search_path = ''` that reads `profiles.is_admin` for `auth.uid()`. Because the admin acts under their own JWT, direct table writes work for `gameweek_stats` / `gameweek_scores` / `gameweeks`; no RPC is needed for those.

**Two rules that follow from this:**

1. Admin operations that write **on behalf of another user** still need a `SECURITY DEFINER` RPC — `is_admin()` policies gate the *caller*, not the *target row's owner*. `carry_over_missing_selections` is the existing example.
2. `profiles` has **no UPDATE policy on purpose.** That is what stops a user self-granting `is_admin = true` from the browser console. RLS cannot restrict *which columns* an update touches, so re-enabling profile edits (e.g. renaming yourself) requires a narrow policy **plus** a `BEFORE UPDATE` trigger rejecting changes to `is_admin` and `total_points`.

`profiles.total_points` is vestigial — nothing reads or writes it. `Leaderboard.jsx` computes standings client-side from `gameweek_scores`.
