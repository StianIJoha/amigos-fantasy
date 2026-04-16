import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../components/AuthContext'

export default function Leaderboard({ onViewTeam }) {
  const { user } = useAuth()
  const [standings, setStandings] = useState([])
  const [gameweeks, setGameweeks] = useState([])
  const [activeGw, setActiveGw] = useState(null)
  const [gwScores, setGwScores] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetchData()
  }, [])

  async function fetchData() {
    const [{ data: profiles }, { data: scores }, { data: gws }] = await Promise.all([
      supabase.from('profiles').select('*'),
      supabase.from('gameweek_scores').select('*, gameweeks(number, label)'),
      supabase.from('gameweeks').select('*').order('number'),
    ])

    setGameweeks(gws || [])
    const active = gws?.find(g => g.is_active)
    setActiveGw(active?.id || null)

    // Build total standings
    const totals = (profiles || []).map(p => {
      const userScores = (scores || []).filter(s => s.user_id === p.id)
      const total = userScores.reduce((sum, s) => sum + s.points, 0)
      return { ...p, total_points: total }
    }).sort((a, b) => b.total_points - a.total_points)

    setStandings(totals)

    if (active) {
      const gw = (scores || [])
        .filter(s => s.gameweek_id === active.id)
        .sort((a, b) => b.points - a.points)
        .map(s => {
          const profile = profiles?.find(p => p.id === s.user_id)
          return { ...s, display_name: profile?.display_name || 'Unknown' }
        })
      setGwScores(gw)
    }

    setLoading(false)
  }

  if (loading) return <div className="page"><p>Loading...</p></div>

  const medals = ['🥇', '🥈', '🥉']

  return (
    <div className="page leaderboard-page">
      <div className="page-header">
        <div>
          <h2 className="page-title">Leaderboard</h2>
          <p className="page-sub">Season standings</p>
        </div>
      </div>

      {gwScores.length > 0 && (
        <div className="section">
          <h3 className="section-title">This Gameweek</h3>
          <div className="board">
            {gwScores.map((entry, i) => (
              <div
                key={entry.id}
                className={`board-row clickable ${entry.user_id === user?.id ? 'my-row' : ''}`}
                onClick={() => onViewTeam(entry.user_id, entry.display_name)}
              >
                <span className="rank">{i < 3 ? medals[i] : `#${i + 1}`}</span>
                <span className="board-name">{entry.display_name}</span>
                <span className="board-pts">{entry.points} pts</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="section">
        <h3 className="section-title">Overall Standings</h3>
        <div className="board">
          {standings.map((entry, i) => (
            <div
              key={entry.id}
              className={`board-row clickable ${entry.id === user?.id ? 'my-row' : ''}`}
              onClick={() => onViewTeam(entry.id, entry.display_name)}
            >
              <span className="rank">{i < 3 ? medals[i] : `#${i + 1}`}</span>
              <span className="board-name">{entry.display_name}</span>
              <span className="board-pts">{entry.total_points} pts</span>
            </div>
          ))}
          {standings.length === 0 && (
            <div className="empty-state">No scores yet — gameweek hasn't been scored</div>
          )}
        </div>
      </div>
    </div>
  )
}
