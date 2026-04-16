# ⚽ Amigos Fantasy

Fantasy football for KFUM Amigos. Pick your squad, choose your starters, and compete against your friends each gameweek.

---

## 🚀 Getting Started

### Step 1 — Create a Supabase project

1. Go to [supabase.com](https://supabase.com) and create a free account
2. Create a new project (remember your database password)
3. Once the project is ready, go to **SQL Editor**
4. Paste the entire contents of `supabase_setup.sql` and click **Run**
5. This creates all tables, seeds the players, and sets up auth triggers

### Step 2 — Get your Supabase credentials

1. In your Supabase project, go to **Settings → API**
2. Copy your **Project URL** and **anon public** key

### Step 3 — Set up environment variables

1. Copy `.env.example` to `.env`:
   ```
   cp .env.example .env
   ```
2. Fill in your values:
   ```
   VITE_SUPABASE_URL=https://xxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=eyJhbGci...
   ```

### Step 4 — Run locally

```bash
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173)

---

## 🔧 Make yourself admin

After signing up for the first time:

1. Go to your Supabase project → **Table Editor → profiles**
2. Find your row and set `is_admin` to `true`
3. Refresh the app — you'll see the **Admin** tab in the nav

---

## 📦 Deploy to Vercel (free)

1. Push your code to a GitHub repo
2. Go to [vercel.com](https://vercel.com) and import the repo
3. In Vercel's project settings, add your environment variables:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
4. Deploy — Vercel gives you a public URL to share with friends

---

## 🏆 How it works

### For players (your friends):
1. Sign up with email + password
2. Go to **My Team**, pick your 8-man squad from the KFUM Amigos roster
3. Set your 5 starters (at least 1 GK, 1 DEF, 1 MID, 1 FWD)
4. Pick your captain (gets double points)
5. Hit **Save Team** before the match

### For admin (you):
1. After the match, go to the **Admin** tab
2. Enter stats for each player (minutes, goals, assists, clean sheet, cards)
3. Hit **Save Stats**
4. Hit **Calculate All Scores** — this calculates everyone's points and updates the leaderboard

### Points system:
| Event | Points |
|---|---|
| 60+ minutes played | +2 |
| Goal (FWD) | +4 |
| Goal (MID) | +5 |
| Goal (DEF/GK) | +6 |
| Assist | +3 |
| Clean sheet (DEF/GK) | +4 |
| Clean sheet (MID) | +1 |
| Yellow card | -1 |
| Red card | -3 |
| Captain | ×2 |

---

## ➕ Adding a new gameweek

In Supabase SQL Editor, run:
```sql
-- Deactivate old gameweek
update gameweeks set is_active = false;

-- Add new gameweek
insert into gameweeks (number, label, is_active)
values (2, 'Gameweek 2', true);
```

---

## 🛠 Tech stack

- **React** + Vite
- **Supabase** (PostgreSQL + Auth)
- **Vercel** (hosting)
