import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../components/AuthContext'

const POS_NOR = { GK: 'KEE', DEF: 'FOR', MID: 'MID', FWD: 'ANG' }
const POSITIONS = ['GK', 'DEF', 'MID', 'FWD']

function shortName(name) {
  if (!name) return ''
  const parts = name.split(' ')
  if (parts.length === 1) return name
  return `${parts[0][0]}. ${parts[parts.length - 1]}`
}

function buildBestTeam(stats) {
  const sorted = [...stats].sort((a, b) => b.points - a.points)

  const starters = []
  const used = new Set()
  const posCounts = {}

  // Mandatory minimums: 1 DEF, 1 MID, 1 FWD
  for (const pos of ['DEF', 'MID', 'FWD']) {
    const best = sorted.find(p => p.position === pos && !used.has(p.player_id))
    if (best) { starters.push(best); used.add(best.player_id); posCounts[pos] = 1 }
  }

  // Fill remaining slots with best available, max 2 per position for DEF/MID/FWD
  for (const p of sorted) {
    if (starters.length >= 5) break
    if (used.has(p.player_id)) continue
    const count = posCounts[p.position] || 0
    if (p.position !== 'GK' && count >= 2) continue
    starters.push(p)
    used.add(p.player_id)
    posCounts[p.position] = count + 1
  }

  const bench = []
  for (const p of sorted) {
    if (bench.length >= 3) break
    if (!used.has(p.player_id)) { bench.push(p); used.add(p.player_id) }
  }

  const captain = starters.reduce((best, p) => p.points > best.points ? p : best, starters[0])

  const totalPoints = starters.reduce((sum, p) => {
    return sum + (p.player_id === captain?.player_id ? p.points * 2 : p.points)
  }, 0)

  return { starters, bench, captain, totalPoints }
}

export default function Leaderboard({ onViewTeam }) {
  const { user } = useAuth()
  const [standings, setStandings] = useState([])
  const [gameweeks, setGameweeks] = useState([])
  const [activeGw, setActiveGw] = useState(null)
  const [gwScores, setGwScores] = useState([])
  const [loading, setLoading] = useState(true)

  // Collapsible sections
  const [standingsOpen, setStandingsOpen] = useState(false)
  const [gwOpen, setGwOpen] = useState(false)
  const [resultsOpen, setResultsOpen] = useState(false)

  // Team of the gameweek state
  const [totwOpen, setTotwOpen] = useState(false)
  const [totwGw, setTotwGw] = useState(null)
  const [totwTeam, setTotwTeam] = useState(null)
  const [totwLoading, setTotwLoading] = useState(false)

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
    setActiveGw(active || null)

    // Build total standings
    const totals = (profiles || []).map(p => {
      const userScores = (scores || []).filter(s => s.user_id === p.id && !s.excluded_from_standings)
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
      setTotwGw(active)
    } else if (gws?.length) {
      setTotwGw(gws[gws.length - 1])
    }

    setLoading(false)
  }

  async function loadTotwForGw(gw) {
    setTotwLoading(true)
    setTotwTeam(null)
    const { data } = await supabase
      .from('gameweek_stats')
      .select('*, players(name, position)')
      .eq('gameweek_id', gw.id)

    if (!data?.length) {
      setTotwTeam(null)
      setTotwLoading(false)
      return
    }

    const stats = data.map(s => ({
      player_id: s.player_id,
      name: s.players.name,
      position: s.players.position,
      points: s.points_calculated || 0,
    }))

    setTotwTeam(buildBestTeam(stats))
    setTotwLoading(false)
  }

  function handleTotwToggle() {
    const next = !totwOpen
    setTotwOpen(next)
    if (next && totwGw && !totwTeam) loadTotwForGw(totwGw)
  }

  async function handleTotwNav(direction) {
    const idx = gameweeks.findIndex(g => g.id === totwGw.id)
    const next = gameweeks[idx + direction]
    if (!next) return
    setTotwGw(next)
    await loadTotwForGw(next)
  }

  if (loading) return <div className="page"><p>Loading...</p></div>

  const resultsWithData = [...gameweeks]
    .filter(g => g.opponent && g.goals_for != null && g.goals_against != null)
    .sort((a, b) => b.number - a.number)

  function ordinal(n) {
    const s = ['th', 'st', 'nd', 'rd']
    const v = n % 100
    return n + (s[(v - 20) % 10] || s[v] || s[0])
  }

  const totwIdx = gameweeks.findIndex(g => g.id === totwGw?.id)

  return (
    <div className="page leaderboard-page">
      <div className="page-header">
        <div>
          <h2 className="page-title">Leaderboard</h2>
          <p className="page-sub">Season standings</p>
        </div>
      </div>

      <div className="section" style={{ marginBottom: standingsOpen ? '1.5rem' : '0.5rem' }}>
        <button
          className={`section-title collapsible${standingsOpen ? ' is-open' : ''}`}
          onClick={() => setStandingsOpen(o => !o)}
        >
          Overall Standings
          <span className="collapse-arrow">{standingsOpen ? '▲' : '▼'}</span>
        </button>
        {standingsOpen && (
          <div className="board collapsible-board">
            {standings.length === 0 ? (
              <div className="empty-state">No scores yet — gameweek hasn't been scored</div>
            ) : standings.map((entry, i) => (
              <div
                key={entry.id}
                className={`board-row clickable ${entry.id === user?.id ? 'my-row' : ''}`}
                onClick={() => onViewTeam(entry.id, entry.display_name)}
              >
                <span className="rank">{ordinal(i + 1)}</span>
                <span className="board-name">{entry.display_name}</span>
                <span className="board-pts">{entry.total_points} pts</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {resultsWithData.length > 0 && (
        <div className="section" style={{ marginBottom: resultsOpen ? '1.5rem' : '0.5rem' }}>
          <button
            className={`section-title collapsible${resultsOpen ? ' is-open' : ''}`}
            onClick={() => setResultsOpen(o => !o)}
          >
            Resultater
            <span className="collapse-arrow">{resultsOpen ? '▲' : '▼'}</span>
          </button>
          {resultsOpen && (
            <div className="results-list">
              {resultsWithData.map(gw => {
                const isWin = gw.goals_for > gw.goals_against
                const isDraw = gw.goals_for === gw.goals_against
                const scoreDisplay = gw.is_home !== false
                  ? `KFUM Amigos ${gw.goals_for} - ${gw.goals_against} ${gw.opponent}`
                  : `${gw.opponent} ${gw.goals_against} - ${gw.goals_for} KFUM Amigos`
                return (
                  <div key={gw.id} className="result-card">
                    <div className="result-card-gw">Runde {gw.number}</div>
                    <div className="result-card-score">{scoreDisplay}</div>
                    <div className="result-card-meta">
                      <span className={`result-outcome ${isWin ? 'win' : isDraw ? 'draw' : 'loss'}`}>
                        {isWin ? 'S' : isDraw ? 'U' : 'T'}
                      </span>
                      <span className="result-venue">{gw.is_home !== false ? 'Hjemme' : 'Borte'}</span>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      {gwScores.length > 0 && (
        <div className="section" style={{ marginBottom: gwOpen ? '1.5rem' : '0.5rem' }}>
          <button
            className={`section-title collapsible${gwOpen ? ' is-open' : ''}`}
            onClick={() => setGwOpen(o => !o)}
          >
            This Gameweek
            <span className="collapse-arrow">{gwOpen ? '▲' : '▼'}</span>
          </button>
          {gwOpen && (
            <div className="board collapsible-board">
              {gwScores.map((entry, i) => (
                <div
                  key={entry.id}
                  className={`board-row clickable ${entry.user_id === user?.id ? 'my-row' : ''}`}
                  onClick={() => onViewTeam(entry.user_id, entry.display_name)}
                >
                  <span className="rank">{ordinal(i + 1)}</span>
                  <span className="board-name">{entry.display_name}</span>
                  <span className="board-pts">{entry.points} pts</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {gameweeks.length > 0 && (
        <div className="section" style={{ marginBottom: totwOpen ? '1.5rem' : '0.5rem' }}>
          <button
            className={`section-title collapsible${totwOpen ? ' is-open' : ''}`}
            onClick={handleTotwToggle}
          >
            Team of the Gameweek
            <span className="collapse-arrow">{totwOpen ? '▲' : '▼'}</span>
          </button>

          {totwOpen && (
            <div className={`totw-body${totwOpen ? ' open' : ''}`}>
              <div className="gw-navigator" style={{ margin: '0.75rem 0 0.5rem' }}>
                <button
                  className="gw-nav-btn"
                  onClick={() => handleTotwNav(-1)}
                  disabled={totwIdx <= 0}
                >‹</button>
                <span className="gw-nav-label">{totwGw?.label || '—'}</span>
                <button
                  className="gw-nav-btn"
                  onClick={() => handleTotwNav(1)}
                  disabled={totwIdx >= gameweeks.length - 1}
                >›</button>
              </div>

              {totwLoading && <p style={{ textAlign: 'center', padding: '1rem', color: 'var(--text-dim)' }}>Loading...</p>}

              {!totwLoading && !totwTeam && (
                <div className="empty-state" style={{ padding: '1rem 0' }}>No stats scored for this gameweek yet</div>
              )}

              {!totwLoading && totwTeam && (
                <>
                  <p className="totw-points">Best possible: {totwTeam.totalPoints} pts</p>
                  <div className="pitch-container" style={{ marginBottom: '0.5rem' }}>
                    <div className="pitch">
                      {['FWD', 'MID', 'DEF', 'GK'].map(pos => {
                        const row = totwTeam.starters.filter(p => p.position === pos)
                        if (!row.length) return null
                        return (
                          <div key={pos} className="pitch-row">
                            {row.map(player => (
                              <div
                                key={player.player_id}
                                className={`pitch-player pos-${pos.toLowerCase()}${totwTeam.captain?.player_id === player.player_id ? ' is-captain' : ''}`}
                              >
                                {totwTeam.captain?.player_id === player.player_id && <span className="captain-badge">C</span>}
                                <div className="pitch-player-shirt">{POS_NOR[player.position]}</div>
                                <div className="pitch-player-name">{shortName(player.name)}</div>
                                <div className="pitch-player-pts">{player.points} pts</div>
                              </div>
                            ))}
                          </div>
                        )
                      })}
                    </div>
                    <div className="bench-strip">
                      <div className="bench-label">Bench</div>
                      <div className="bench-row">
                        {totwTeam.bench.map(player => (
                          <div key={player.player_id} className={`pitch-player bench pos-${player.position.toLowerCase()}`}>
                            <div className="pitch-player-shirt">{POS_NOR[player.position]}</div>
                            <div className="pitch-player-name">{shortName(player.name)}</div>
                            <div className="pitch-player-pts">{player.points} pts</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
