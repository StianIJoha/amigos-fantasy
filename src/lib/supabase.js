import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const supabase = createClient(supabaseUrl, supabaseAnonKey)

// Points calculation rules
export const POINTS_RULES = {
  appearance: 1,           // played at all
  minutesPlayed: 1,        // 60+ minutes (bonus on top of appearance)
  goalGK: 6,
  goalDEF: 6,
  goalMID: 5,
  goalFWD: 4,
  assist: 3,
  cleanSheetGK: 4,
  cleanSheetDEF: 4,
  cleanSheetMID: 1,
  yellowCard: -1,
  redCard: -2,
}

export function calculatePlayerPoints(stats, position) {
  let points = 0
  if (stats.minutes_played > 0) points += POINTS_RULES.appearance
  if (stats.minutes_played >= 60) points += POINTS_RULES.minutesPlayed
  if (stats.goals > 0) {
    const goalPoints = position === 'GK' ? POINTS_RULES.goalGK
      : position === 'DEF' ? POINTS_RULES.goalDEF
      : position === 'MID' ? POINTS_RULES.goalMID
      : POINTS_RULES.goalFWD
    points += stats.goals * goalPoints
  }
  points += stats.assists * POINTS_RULES.assist
  if (stats.clean_sheet) {
    if (position === 'GK') points += POINTS_RULES.cleanSheetGK
    else if (position === 'DEF') points += POINTS_RULES.cleanSheetDEF
    else if (position === 'MID') points += POINTS_RULES.cleanSheetMID
  }
  points += stats.yellow_cards * POINTS_RULES.yellowCard
  points += stats.red_cards * POINTS_RULES.redCard
  return Math.max(0, points)
}
