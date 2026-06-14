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
  cleanSheetMID: 1,
  motm: 2,
  yellowCard: -1,
  redCard: -2,
  penaltySave: 5,          // GK only
  penaltyMiss: -2,         // any position
  // GK/DEF: start at 4 points, -1 per goal conceded (passed as goalsAgainst)
}

export function calculatePlayerPoints(stats, position, goalsAgainst = null) {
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
  if ((position === 'GK' || position === 'DEF') && stats.minutes_played > 0 && goalsAgainst !== null) {
    points += Math.max(0, 4 - goalsAgainst)
  }
  if (position === 'MID' && stats.minutes_played > 0 && goalsAgainst === 0) {
    points += POINTS_RULES.cleanSheetMID
  }
  if (position === 'GK' && stats.penalty_saves > 0) points += stats.penalty_saves * POINTS_RULES.penaltySave
  if (stats.is_motm) points += POINTS_RULES.motm
  points += stats.yellow_cards * POINTS_RULES.yellowCard
  points += stats.red_cards * POINTS_RULES.redCard
  points += (stats.penalties_missed || 0) * POINTS_RULES.penaltyMiss
  return points
}
