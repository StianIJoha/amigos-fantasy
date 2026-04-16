import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../components/AuthContext'

const POSITIONS = ['GK', 'DEF', 'MID', 'FWD']
const POSITION_LABELS = { GK: 'Goalkeeper', DEF: 'Defender', MID: 'Midfielder', FWD: 'Forward' }

export default function TeamSelection() {
  const { user } = useAuth()
  const [players, setPlayers] = useState([])
  const [gameweek, setGameweek] = useState(null)
  const [squad, setSquad] = useState([])       // 8 selected player ids
  const [starters, setStarters] = useState([]) // 5 starter ids
  const [captain, setCaptain] = useState(null) // 1 captain id
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  const [myScore, setMyScore] = useState(null)

  useEffect(() => {
    fetchData()
  }, [user])

  async function fetchData() {
    const [{ data: playerData }, { data: gwData }] = await Promise.all([
      supabase.from('players').select('*').order('position').order('name'),
      supabase.from('gameweeks').select('*').eq('is_active', true).single()
    ])
    setPlayers(playerData || [])
    setGameweek(gwData)

    if (gwData) {
      const { data: selData } = await supabase
        .from('selections')
        .select('*, players(*)')
        .eq('user_id', user.id)
        .eq('gameweek_id', gwData.id)

      if (selData?.length) {
        setSquad(selData.map(s => s.player_id))
        setStarters(selData.filter(s => s.is_starter).map(s => s.player_id))
        setCaptain(selData.find(s => s.is_captain)?.player_id || null)
      }

      const { data: scoreData } = await supabase
        .from('gameweek_scores')
        .select('points')
        .eq('user_id', user.id)
        .eq('gameweek_id', gwData.id)
        .single()
      if (scoreData) setMyScore(scoreData.points)
    }
  }

  function toggleSquad(playerId) {
    if (squad.includes(playerId)) {
      setSquad(squad.filter(id => id !== playerId))
      setStarters(starters.filter(id => id !== playerId))
      if (captain === playerId) setCaptain(null)
    } else {
      if (squad.length >= 8) return
      setSquad([...squad, playerId])
    }
  }

  function toggleStarter(playerId) {
    if (!squad.includes(playerId)) return
    if (starters.includes(playerId)) {
      setStarters(starters.filter(id => id !== playerId))
      if (captain === playerId) setCaptain(null)
    } else {
      if (starters.length >= 5) return
      setStarters([...starters, playerId])
    }
  }

  function toggleCaptain(playerId) {
    if (!starters.includes(playerId)) return
    setCaptain(captain === playerId ? null : playerId)
  }

  function validateSelection() {
    if (squad.length !== 8) return 'Select exactly 8 players for your squad'
    if (starters.length !== 5) return 'Select exactly 5 starters'
    if (!captain) return 'Select a captain'

    const starterPlayers = players.filter(p => starters.includes(p.id))
    const positions = starterPlayers.map(p => p.position)
    for (const pos of POSITIONS) {
      if (!positions.includes(pos)) return `Must have at least 1 ${POSITION_LABELS[pos]} in starters`
    }
    return null
  }

  async function saveSelection() {
    const validationError = validateSelection()
    if (validationError) { setError(validationError); return }
    setError('')
    setSaving(true)

    // Delete existing selections
    await supabase.from('selections')
      .delete()
      .eq('user_id', user.id)
      .eq('gameweek_id', gameweek.id)

    // Insert new
    const rows = squad.map(playerId => ({
      user_id: user.id,
      gameweek_id: gameweek.id,
      player_id: playerId,
      is_starter: starters.includes(playerId),
      is_captain: captain === playerId,
    }))

    const { error: insertError } = await supabase.from('selections').insert(rows)
    if (insertError) setError(insertError.message)
    else { setSaved(true); setTimeout(() => setSaved(false), 3000) }
    setSaving(false)
  }

  const squadCount = squad.length
  const startersCount = starters.length

  return (
    <div className="page team-page">
      <div className="page-header">
        <div>
          <h2 className="page-title">{gameweek?.label || 'No Active Gameweek'}</h2>
          <p className="page-sub">Pick your 8-man squad, choose 5 starters, and set your captain</p>
        </div>
        {myScore !== null && (
          <div className="score-badge">
            <span className="score-num">{myScore}</span>
            <span className="score-label">pts</span>
          </div>
        )}
      </div>

      <div className="selection-status">
        <div className={`status-pill ${squadCount === 8 ? 'done' : ''}`}>
          Squad: {squadCount}/8
        </div>
        <div className={`status-pill ${startersCount === 5 ? 'done' : ''}`}>
          Starters: {startersCount}/5
        </div>
        <div className={`status-pill ${captain ? 'done' : ''}`}>
          Captain: {captain ? players.find(p => p.id === captain)?.name?.split(' ')[0] : 'None'}
        </div>
      </div>

      {POSITIONS.map(pos => {
        const posPlayers = players.filter(p => p.position === pos)
        return (
          <div key={pos} className="position-group">
            <div className="position-header">
              <span className="position-tag">{pos}</span>
              <span className="position-label">{POSITION_LABELS[pos]}</span>
            </div>
            <div className="player-grid">
              {posPlayers.map(player => {
                const inSquad = squad.includes(player.id)
                const isStarter = starters.includes(player.id)
                const isCaptain = captain === player.id
                return (
                  <div
                    key={player.id}
                    className={`player-card ${inSquad ? 'in-squad' : ''} ${isStarter ? 'is-starter' : ''} ${isCaptain ? 'is-captain' : ''}`}
                  >
                    <div className="player-name">{player.name}</div>
                    <div className="player-actions">
                      <button
                        className={`action-btn squad-btn ${inSquad ? 'active' : ''}`}
                        onClick={() => toggleSquad(player.id)}
                        title={inSquad ? 'Remove from squad' : 'Add to squad'}
                      >
                        {inSquad ? '✓ Squad' : '+ Squad'}
                      </button>
                      {inSquad && (
                        <button
                          className={`action-btn starter-btn ${isStarter ? 'active' : ''}`}
                          onClick={() => toggleStarter(player.id)}
                          title={isStarter ? 'Move to bench' : 'Set as starter'}
                        >
                          {isStarter ? '▶ Starting' : '▷ Bench'}
                        </button>
                      )}
                      {isStarter && (
                        <button
                          className={`action-btn captain-btn ${isCaptain ? 'active' : ''}`}
                          onClick={() => toggleCaptain(player.id)}
                          title={isCaptain ? 'Remove captain' : 'Make captain'}
                        >
                          {isCaptain ? '© Captain' : 'C'}
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )
      })}

      {error && <div className="form-error save-error">{error}</div>}

      <button
        className={`save-btn ${saved ? 'saved' : ''}`}
        onClick={saveSelection}
        disabled={saving}
      >
        {saving ? 'Saving...' : saved ? '✓ Saved!' : 'Save Team'}
      </button>
    </div>
  )
}
