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
  const [starters, setStarters] = useState([])
  const [bench, setBench] = useState([])
  const [captain, setCaptain] = useState(null)
  const [gameweekLabel, setGameweekLabel] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(true)
  const [noTeam, setNoTeam] = useState(false)

  useEffect(() => {
    fetchTeam()
  }, [userId])

  async function fetchTeam() {
    setLoading(true)
    setNoTeam(false)

    const [{ data: playerData }, { data: gwData }] = await Promise.all([
      supabase.from('players').select('*'),
      supabase.from('gameweeks').select('*').eq('is_active', true).single(),
    ])

    setPlayers(playerData || [])

    if (!gwData) {
      setNoTeam(true)
      setLoading(false)
      return
    }

    // Determine which gameweek to show based on deadline
    const deadlinePassed = !gwData.deadline || new Date() >= new Date(gwData.deadline)

    let targetGwId = gwData.id
    let label = gwData.label

    if (!deadlinePassed) {
      // Deadline hasn't passed — show previous gameweek team
      const { data: allGws } = await supabase
        .from('gameweeks')
        .select('id, number, label')
        .order('number', { ascending: false })

      const prevGw = allGws?.find(g => g.id !== gwData.id)
      if (prevGw) {
        targetGwId = prevGw.id
        label = prevGw.label
        setNotice(`Showing ${prevGw.label} team — current team hidden until deadline passes`)
      } else {
        // No previous gameweek exists
        setNoTeam(true)
        setLoading(false)
        return
      }
    }

    setGameweekLabel(label)

    const { data: selData } = await supabase
      .from('selections')
      .select('*, players(*)')
      .eq('user_id', userId)
      .eq('gameweek_id', targetGwId)

    if (!selData?.length) {
      setNoTeam(true)
      setLoading(false)
      return
    }

    setStarters(selData.filter(s => s.is_starter).map(s => s.player_id))
    setBench(selData.filter(s => !s.is_starter).map(s => s.player_id))
    setCaptain(selData.find(s => s.is_captain)?.player_id || null)
    setLoading(false)
  }

  if (loading) return <div className="page"><p>Loading...</p></div>

  return (
    <div className="page team-page">
      <div className="page-header">
        <div>
          <h2 className="page-title">{displayName}</h2>
          <p className="page-sub">{gameweekLabel || 'No Active Gameweek'}</p>
        </div>
        <div className="header-right">
          <button className="secondary-btn" onClick={onBack}>Back</button>
        </div>
      </div>

      {notice && <div className="carryover-banner">{notice}</div>}

      {noTeam ? (
        <div className="empty-state" style={{ marginTop: '2rem' }}>
          {displayName} hasn't picked a team yet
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
                    </div>
                  ))}
                </div>
              )
            })}
          </div>

          <div className="bench-strip">
            <div className="bench-label">Bench</div>
            <div className="bench-row">
              {bench.map(id => {
                const player = players.find(p => p.id === id)
                return (
                  <div
                    key={id}
                    className={`pitch-player bench pos-${player?.position.toLowerCase()}`}
                  >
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
