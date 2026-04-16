import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

const POS_NOR = { GK: 'KEE', DEF: 'FOR', MID: 'MID', FWD: 'ANG' }

function shortName(name) {
  if (!name) return ''
  const parts = name.split(' ')
  if (parts.length === 1) return name
  return `${parts[0][0]}. ${parts[parts.length - 1]}`
}

export default function ViewTeam({ userId, displayName, onBack }) {
  const [players, setPlayers] = useState([])
  const [activeGw, setActiveGw] = useState(null)
  const [allGameweeks, setAllGameweeks] = useState([])
  const [selectedGw, setSelectedGw] = useState(null)
  const [starters, setStarters] = useState([])
  const [bench, setBench] = useState([])
  const [captain, setCaptain] = useState(null)
  const [notice, setNotice] = useState('')
  const [score, setScore] = useState(null)
  const [playerPoints, setPlayerPoints] = useState({})
  const [loading, setLoading] = useState(true)
  const [noTeam, setNoTeam] = useState(false)

  useEffect(() => {
    fetchInitial()
  }, [userId])

  async function fetchInitial() {
    setLoading(true)

    const [{ data: playerData }, { data: gwData }, { data: gwsData }] = await Promise.all([
      supabase.from('players').select('*'),
      supabase.from('gameweeks').select('*').eq('is_active', true).single(),
      supabase.from('gameweeks').select('*').order('number', { ascending: false }),
    ])

    setPlayers(playerData || [])
    setActiveGw(gwData)
    setAllGameweeks(gwsData || [])

    if (!gwData) {
      setNoTeam(true)
      setLoading(false)
      return
    }

    // For the initial load: apply deadline logic on the active GW
    const deadlinePassed = !gwData.deadline || new Date() >= new Date(gwData.deadline)

    if (!deadlinePassed) {
      // Show previous gameweek — deadline hasn't passed
      const prevGw = (gwsData || []).find(g => g.id !== gwData.id)
      if (prevGw) {
        setSelectedGw(prevGw)
        await loadSelectionsForGw(prevGw, `Showing ${prevGw.label} team — current team hidden until deadline passes`)
      } else {
        setSelectedGw(gwData)
        setNoTeam(true)
      }
    } else {
      setSelectedGw(gwData)
      await loadSelectionsForGw(gwData, '')
    }

    setLoading(false)
  }

  async function loadSelectionsForGw(gw, noticeText = '') {
    setNoTeam(false)
    setNotice(noticeText)
    setStarters([])
    setBench([])
    setCaptain(null)
    setScore(null)
    setPlayerPoints({})

    const [{ data: selData }, { data: statsData }, { data: scoreData }] = await Promise.all([
      supabase.from('selections').select('*').eq('user_id', userId).eq('gameweek_id', gw.id),
      supabase.from('gameweek_stats').select('player_id, points_calculated').eq('gameweek_id', gw.id),
      supabase.from('gameweek_scores').select('points').eq('user_id', userId).eq('gameweek_id', gw.id).single(),
    ])

    if (!selData?.length) {
      setNoTeam(true)
      return
    }

    setStarters(selData.filter(s => s.is_starter).map(s => s.player_id))
    const benchSorted = selData.filter(s => !s.is_starter).sort((a, b) => (a.bench_order || 99) - (b.bench_order || 99))
    setBench(benchSorted.map(s => s.player_id))
    setCaptain(selData.find(s => s.is_captain)?.player_id || null)

    if (statsData?.length) {
      const pts = {}
      statsData.forEach(s => { pts[s.player_id] = s.points_calculated || 0 })
      setPlayerPoints(pts)
    }

    if (scoreData) setScore(scoreData.points)
  }

  async function handleGwNav(direction) {
    const idx = allGameweeks.findIndex(g => g.id === selectedGw.id)
    const next = allGameweeks[idx + direction]
    if (!next) return

    // Deadline check only applies when navigating to the active GW
    const isActive = activeGw && next.id === activeGw.id
    const deadlinePassed = !activeGw?.deadline || new Date() >= new Date(activeGw.deadline)

    if (isActive && !deadlinePassed) {
      // Can't navigate to active GW before deadline — skip to the one before it
      return
    }

    setSelectedGw(next)
    await loadSelectionsForGw(next, '')
  }

  if (loading) return <div className="page"><p>Loading...</p></div>

  const gwIndex = allGameweeks.findIndex(g => g.id === selectedGw?.id)
  // Can't go newer if the next newer GW is the active GW and deadline hasn't passed
  const deadlinePassed = !activeGw?.deadline || new Date() >= new Date(activeGw.deadline)
  const canGoNewer = gwIndex > 0 && (deadlinePassed || allGameweeks[gwIndex - 1]?.id !== activeGw?.id)
  const canGoOlder = gwIndex < allGameweeks.length - 1

  return (
    <div className="page team-page">
      <div className="page-header">
        <div>
          <h2 className="page-title">{displayName}</h2>
          <p className="page-sub">{selectedGw?.label || 'No Active Gameweek'}</p>
        </div>
        <div className="header-right">
          {score !== null && (
            <div className="score-badge">
              <span className="score-num">{score}</span>
              <span className="score-label">pts</span>
            </div>
          )}
          <button className="secondary-btn" onClick={onBack}>Back</button>
        </div>
      </div>

      <div className="gw-navigator">
        <button className="gw-nav-btn" onClick={() => handleGwNav(1)} disabled={!canGoOlder}>‹</button>
        <span className="gw-nav-label">{selectedGw?.label || '—'}</span>
        <button className="gw-nav-btn" onClick={() => handleGwNav(-1)} disabled={!canGoNewer}>›</button>
      </div>

      {notice && <div className="carryover-banner">{notice}</div>}

      {noTeam ? (
        <div className="empty-state" style={{ marginTop: '2rem' }}>
          {displayName} hasn't picked a team for this gameweek
        </div>
      ) : (
        <div className="pitch-container">
          <div className="pitch">
            {['FWD', 'MID', 'DEF', 'GK'].map(pos => {
              const rowPlayers = starters
                .map(id => players.find(p => p.id === id))
                .filter(p => p?.position === pos)
              if (rowPlayers.length === 0) return null
              return (
                <div key={pos} className="pitch-row">
                  {rowPlayers.map(player => (
                    <div
                      key={player.id}
                      className={`pitch-player pos-${pos.toLowerCase()}${captain === player.id ? ' is-captain' : ''}`}
                    >
                      {captain === player.id && <span className="captain-badge">C</span>}
                      <div className="pitch-player-shirt">{POS_NOR[player.position]}</div>
                      <div className="pitch-player-name">{shortName(player.name)}</div>
                      {playerPoints[player.id] !== undefined && (
                        <div className="pitch-player-pts">
                          {captain === player.id ? playerPoints[player.id] * 2 : playerPoints[player.id]} pts
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )
            })}
          </div>

          <div className="bench-strip">
            <div className="bench-label">Bench</div>
            <div className="bench-row">
              {bench.map((id, idx) => {
                const player = players.find(p => p.id === id)
                return (
                  <div
                    key={id}
                    className={`pitch-player bench pos-${player?.position.toLowerCase()}`}
                  >
                    <span className="bench-priority">{idx + 1}</span>
                    <div className="pitch-player-shirt">{POS_NOR[player?.position]}</div>
                    <div className="pitch-player-name">{shortName(player?.name)}</div>
                    {playerPoints[id] !== undefined && (
                      <div className="pitch-player-pts">{playerPoints[id]} pts</div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
