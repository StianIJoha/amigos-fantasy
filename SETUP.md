# Setup Guide

## Step 1 — Create a Supabase project

1. Go to [supabase.com](https://supabase.com) and create a free account
2. Create a new project (remember your database password)
3. Once the project is ready, go to **SQL Editor**
4. Paste the entire contents of `supabase_setup.sql` and click **Run**
5. This creates all tables, seeds the players, and sets up auth triggers

## Step 2 — Get your Supabase credentials

1. In your Supabase project, go to **Settings → API**
2. Copy your **Project URL** and **anon public** key

## Step 3 — Set up environment variables

Create a `.env` file in the project root:
```
VITE_SUPABASE_URL=https://xxxx.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGci...
```

For local development with a separate test database, create `.env.development.local` with the test project credentials. Vite picks this up automatically when running `npm run dev`.

## Step 4 — Run locally

```bash
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173)

## Step 5 — Make yourself admin

After signing up for the first time:

1. Go to your Supabase project → **Table Editor → profiles**
2. Find your row and set `is_admin` to `true`
3. Refresh the app — you'll see the **Admin** tab in the nav

---

## Deploy to Vercel

1. Push your code to a GitHub repo
2. Go to [vercel.com](https://vercel.com) and import the repo
3. Add environment variables in Vercel's project settings:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
4. Deploy

---

## Managing Gameweeks

Gameweeks are created and managed through the **Admin** tab in the app. After each match:

1. Go to **Admin → Gameweeks**
2. Enter the opponent, score, and whether it was home or away
3. Switch to the **Stats** tab and enter player stats
4. Hit **Calculate All Scores** to update the leaderboard

---

## Admin Scoring Notes

- Clean sheet points for GK/DEF are calculated dynamically: `max(0, 4 - goals conceded)`
- Penalties scored are tracked separately for display but count within the goals total
- Players excluded from standings are preserved when recalculating scores
