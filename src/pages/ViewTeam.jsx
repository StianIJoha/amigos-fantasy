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
  const [captains, setCaptains] = useState([])
  const [notice, setNotice] = useState('')
  const [score, setScore] = useState(null)
  const [playerPoints, setPlayerPoints] = useState({})
  const [playerMinutes, setPlayerMinutes] = useState({})
  const [loading, setLoading] = useState(true)
  const [noTeam, setNoTeam] = useState(false)
  const [userChips, setUserChips] = useState([])

  useEffect(() => {
    fetchInitial()
  }, [userId])

  async function fetchInitial() {
    setLoading(true)

    const [{ data: playerData }, { data: gwData }, { data: gwsData }, { data: chipData }] = await Promise.all([
      supabase.from('players').select('*'),
      supabase.from('gameweeks').select('*').eq('is_active', true).single(),
      supabase.from('gameweeks').select('*').order('number', { ascending: false }),
      supabase.from('user_chips').select('*').eq('user_id', userId),
    ])

    setPlayers(playerData || [])
    setActiveGw(gwData)
    setAllGameweeks(gwsData || [])
    setUserChips(chipData || [])

    if (!gwData) {
      setNoTeam(true)
      setLoading(false)
      return
    }

    // For the initial load: apply deadline logic on the active GW
    const deadlinePassed = !gwData.deadline || new Date() >= new Date(gwData.deadline)

    if (!deadlinePassed) {
      // Show previous gameweek — deadline hasn't passed
      const prevGw = (gwsData || []).find(g => g.number < gwData.number)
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
    setCaptains([])
    setScore(null)
    setPlayerPoints({})
    setPlayerMinutes({})

    const [{ data: selData }, { data: statsData }, { data: scoreData }] = await Promise.all([
      supabase.from('selections').select('*').eq('user_id', userId).eq('gameweek_id', gw.id),
      supabase.from('gameweek_stats').select('player_id, points_calculated, minutes_played').eq('gameweek_id', gw.id),
      supabase.from('gameweek_scores').select('points').eq('user_id', userId).eq('gameweek_id', gw.id).single(),
    ])

    if (!selData?.length) {
      setNoTeam(true)
      return
    }

    setStarters(selData.filter(s => s.is_starter).map(s => s.player_id))
    const benchSorted = selData.filter(s => !s.is_starter).sort((a, b) => (a.bench_order || 99) - (b.bench_order || 99))
    setBench(benchSorted.map(s => s.player_id))
    setCaptains(selData.filter(s => s.is_captain).map(s => s.player_id))

    if (statsData?.length) {
      const pts = {}
      const mins = {}
      statsData.forEach(s => {
        pts[s.player_id] = s.points_calculated || 0
        mins[s.player_id] = s.minutes_played ?? undefined
      })
      setPlayerPoints(pts)
      setPlayerMinutes(mins)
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

  // Compute effective lineup (auto-sub: replace 0-min starters with bench players)
  function computeEffectiveLineup() {
    const effective = [...starters]
    const subbedIn = new Set()
    const subbedOut = new Set()
    for (let i = 0; i < effective.length; i++) {
      const sid = effective[i]
      if (playerMinutes[sid] !== 0 && playerMinutes[sid] !== undefined) continue
      const starter = players.find(p => p.id === sid)
      for (const bid of bench) {
        if (subbedIn.has(bid)) continue
        const bencher = players.find(p => p.id === bid)
        if ((playerMinutes[bid] ?? 0) === 0) continue
        if ((starter?.position === 'GK') !== (bencher?.position === 'GK')) continue
        if (bencher?.position !== 'GK') {
          const posCount = effective.filter((id, idx) => {
            if (idx === i) return false
            return players.find(p => p.id === id)?.position === bencher.position
          }).length
          if (posCount >= 2) continue
          if (bencher.position !== starter?.position) {
            const remainingAtVacated = effective.filter((id, idx) => {
              if (idx === i) return false
              return players.find(p => p.id === id)?.position === starter?.position
            }).length
            if (remainingAtVacated < 1) continue
          }
        }
        effective[i] = bid
        subbedIn.add(bid)
        subbedOut.add(sid)
        break
      }
    }
    return { effective, subbedIn, subbedOut }
  }

  const chipUsedInSelectedGw = userChips.find(c => c.gameweek_id === selectedGw?.id) ?? null
  const captainMultiplier = chipUsedInSelectedGw?.chip_name === 'triple_captain' ? 3 : 2

  const hasStats = Object.keys(playerMinutes).length > 0
  const { effective: effectiveStarters, subbedIn, subbedOut } =
    hasStats ? computeEffectiveLineup() : { effective: starters, subbedIn: new Set(), subbedOut: new Set() }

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

      {chipUsedInSelectedGw && (
        <div className="chip-used-banner">
          {chipUsedInSelectedGw.chip_name === 'triple_captain' ? 'Triple Captain'
            : chipUsedInSelectedGw.chip_name === 'double_captain' ? 'Double Captain'
            : chipUsedInSelectedGw.chip_name === 'bench_boost' ? 'Bench Boost'
            : chipUsedInSelectedGw.chip_name} used this gameweek
        </div>
      )}

      {noTeam ? (
        <div className="empty-state" style={{ marginTop: '2rem' }}>
          {displayName} hasn't picked a team for this gameweek
        </div>
      ) : (
        <div className="pitch-container">
          <div className="pitch">
            {['FWD', 'MID', 'DEF', 'GK'].map(pos => {
              const rowPlayers = effectiveStarters
                .map(id => players.find(p => p.id === id))
                .filter(p => p?.position === pos)
              if (rowPlayers.length === 0) return null
              return (
                <div key={pos} className="pitch-row">
                  {rowPlayers.map(player => {
                    const wasSubbedIn = subbedIn.has(player.id)
                    return (
                      <div
                        key={player.id}
                        className={`pitch-player pos-${pos.toLowerCase()}${captains.includes(player.id) ? ' is-captain' : ''}`}
                      >
                        {captains.includes(player.id) && <span className="captain-badge">C</span>}
                        {wasSubbedIn && <span className="sub-in-badge">↑</span>}
                        <div className="pitch-player-shirt">{POS_NOR[player.position]}</div>
                        <div className="pitch-player-name">{shortName(player.name)}</div>
                        {playerPoints[player.id] !== undefined && (
                          <div className="pitch-player-pts">
                            {captains.includes(player.id) ? playerPoints[player.id] * captainMultiplier : playerPoints[player.id]} pts
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )
            })}
          </div>

          <div className="bench-strip">
            <div className="bench-label">Bench</div>
            <div className="bench-row">
              {bench.map((id, idx) => {
                const player = players.find(p => p.id === id)
                const wasSubbedIn = subbedIn.has(id)
                return (
                  <div
                    key={id}
                    className={`pitch-player bench pos-${player?.position.toLowerCase()}${wasSubbedIn ? ' subbed-in' : ''}`}
                  >
                    <span className="bench-priority">{idx + 1}</span>
                    {wasSubbedIn && <span className="sub-in-badge">↑</span>}
                    <div className="pitch-player-shirt">{POS_NOR[player?.position]}</div>
                    <div className="pitch-player-name">{shortName(player?.name)}</div>
                    {playerPoints[id] !== undefined && (
                      <div className="pitch-player-pts">{playerPoints[id]} pts</div>
                    )}
                  </div>
                )
              })}
              {[...subbedOut].map(id => {
                const player = players.find(p => p.id === id)
                return (
                  <div key={id} className={`pitch-player bench subbed-out pos-${player?.position.toLowerCase()}`}>
                    <span className="sub-out-badge">↓</span>
                    <div className="pitch-player-shirt">{POS_NOR[player?.position]}</div>
                    <div className="pitch-player-name">{shortName(player?.name)}</div>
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
