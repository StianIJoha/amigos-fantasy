# Amigos Fantasy

A private fantasy football app built for KFUM Amigos. Managers pick their squad each gameweek, set their starting lineup and captain, and compete on a live leaderboard based on real match stats entered by the admin after each game.

---

## Features

### Team Management
- Pick an 8-man squad from the KFUM Amigos player roster
- Choose 5 starters and 3 bench players each gameweek
- Set your captain (scores double points)
- Auto-substitutions — if a starter played 0 minutes, the first eligible bench player steps in
- Team carries over between gameweeks if no changes are made

### Chips
One-time boosts that can be played once per season, one per gameweek:
- **Triple Captain** — captain scores ×3 instead of ×2
- **Double Captain** — pick 2 captains, both score ×2
- **Bench Boost** — all bench players also score points that gameweek

### Leaderboard & Results
- Live standings updated after each gameweek
- Match results with opponent, score, and home/away
- View any manager's team for any gameweek

### Player Stats
- Season totals for goals, assists, clean sheets, cards, minutes, and more
- Player form based on average points over last 3 completed gameweeks
- Man of the Match (Dagens Kåffagutt) tracking

### Points System
| Event | Points |
|---|---|
| Played any minutes | +1 |
| 60+ minutes played | +1 |
| Goal (FWD) | +4 |
| Goal (MID) | +5 |
| Goal (DEF/GK) | +6 |
| Assist | +3 |
| Clean sheet (GK/DEF) | +4 − goals conceded |
| Clean sheet (MID, 0 conceded) | +1 |
| Man of the Match | +2 |
| Yellow card | -1 |
| Red card | -2 |
| Captain | ×2 |

---

## Tech Stack

- **React** + Vite
- **Supabase** (PostgreSQL + Auth + RLS)
- **Vercel** (hosting)

---

For setup instructions see [SETUP.md](SETUP.md).
