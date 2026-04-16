import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../components/AuthContext'

const POSITIONS = ['GK', 'DEF', 'MID', 'FWD']
const POSITION_LABELS = { GK: 'Goalkeeper', DEF: 'Defender', MID: 'Midfielder', FWD: 'Forward' }
const POS_NOR = { GK: 'KEE', DEF: 'FOR', MID: 'MID', FWD: 'ANG' }

function shortName(name) {
  if (!name) return ''
  const parts = name.split(' ')
  if (parts.length === 1) return name
  return `${parts[0][0]}. ${parts[parts.length - 1]}`
}

export default function TeamSelection() {
  const { user } = useAuth()
  const [players, setPlayers] = useState([])
  const [gameweek, setGameweek] = useState(null)
  const [squad, setSquad] = useState([])
  const [starters, setStarters] = useState([])
  const [captain, setCaptain] = useState(null)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  const [myScore, setMyScore] = useState(null)
  const [editMode, setEditMode] = useState(false)
  const [selectedPlayer, setSelectedPlayer] = useState(null)
  const [carriedOver, setCarriedOver] = useState(null) // previous gw label if carried over

  const showTeamView = squad.length === 8 && !editMode

  useEffect(() => { fetchData() }, [user])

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
      } else {
        // No selections yet — carry over from most recent previous gameweek
        const { data: allGws } = await supabase
          .from('gameweeks')
          .select('id, number, label')
          .order('number', { ascending: false })

        const prevGw = allGws?.find(g => g.id !== gwData.id)
        if (prevGw) {
          const { data: prevSels } = await supabase
            .from('selections')
            .select('*')
            .eq('user_id', user.id)
            .eq('gameweek_id', prevGw.id)

          if (prevSels?.length) {
            setSquad(prevSels.map(s => s.player_id))
            setStarters(prevSels.filter(s => s.is_starter).map(s => s.player_id))
            setCaptain(prevSels.find(s => s.is_captain)?.player_id || null)
            setCarriedOver(prevGw.label)
          }
        }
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

  // ── Pick mode ──────────────────────────────────────────────────────────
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

  // ── Pitch view ─────────────────────────────────────────────────────────
  function handlePitchClick(playerId) {
    setError('')
    const isStarter = starters.includes(playerId)

    if (!selectedPlayer) {
      if (!isStarter && starters.length < 5) {
        setStarters(prev => [...prev, playerId])
        return
      }
      setSelectedPlayer(playerId)
      return
    }

    if (selectedPlayer === playerId) {
      setSelectedPlayer(null)
      return
    }

    const selIsStarter = starters.includes(selectedPlayer)

    if (selIsStarter !== isStarter) {
      const movingToBench = selIsStarter ? selectedPlayer : playerId
      const movingToStarters = selIsStarter ? playerId : selectedPlayer

      // Validate: resulting XI must still have at least 1 of each position
      const newStarters = starters.filter(id => id !== movingToBench).concat(movingToStarters)
      const newStarterPlayers = newStarters.map(id => players.find(p => p.id === id))
      for (const pos of POSITIONS) {
        if (!newStarterPlayers.some(p => p?.position === pos)) {
          setError(`Must keep at least 1 ${POSITION_LABELS[pos]} in your starting XI`)
          setSelectedPlayer(null)
          return
        }
      }

      setError('')
      setStarters(newStarters)
      if (captain === movingToBench) setCaptain(null)
      setSelectedPlayer(null)
      return
    }

    setSelectedPlayer(playerId)
  }

  function toggleCaptain(e, playerId) {
    e.stopPropagation()
    if (!starters.includes(playerId)) return
    setCaptain(captain === playerId ? null : playerId)
  }

  // ── Save ───────────────────────────────────────────────────────────────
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

    await supabase.from('selections')
      .delete()
      .eq('user_id', user.id)
      .eq('gameweek_id', gameweek.id)

    const rows = squad.map(playerId => ({
      user_id: user.id,
      gameweek_id: gameweek.id,
      player_id: playerId,
      is_starter: starters.includes(playerId),
      is_captain: captain === playerId,
    }))

    const { error: insertError } = await supabase.from('selections').insert(rows)
    if (insertError) setError(insertError.message)
    else { setSaved(true); setCarriedOver(null); setTimeout(() => setSaved(false), 3000) }
    setSaving(false)
  }

  const benchPlayers = squad.filter(id => !starters.includes(id))

  // ── TEAM VIEW ──────────────────────────────────────────────────────────
  if (showTeamView) {
    const selIsStarter = selectedPlayer ? starters.includes(selectedPlayer) : null

    return (
      <div className="page team-page">
        <div className="page-header">
          <div>
            <h2 className="page-title">{gameweek?.label || 'No Active Gameweek'}</h2>
            <p className="page-sub">
              {selectedPlayer
                ? `Select a player to swap with ${players.find(p => p.id === selectedPlayer)?.name.split(' ').slice(-1)[0]}`
                : 'Tap a player to swap · Tap C to captain'}
            </p>
          </div>
          <div className="header-right">
            {myScore !== null && (
              <div className="score-badge">
                <span className="score-num">{myScore}</span>
                <span className="score-label">pts</span>
              </div>
            )}
            <button className="secondary-btn" onClick={() => { setEditMode(true); setSelectedPlayer(null) }}>
              Edit Squad
            </button>
          </div>
        </div>

        {carriedOver && (
          <div className="carryover-banner">
            Team carried over from {carriedOver} — save to confirm your selection
          </div>
        )}

        <div className="pitch-container">
          <div className="pitch">
            {['FWD', 'MID', 'DEF', 'GK'].map(pos => {
              const rowPlayers = starters
                .map(id => players.find(p => p.id === id))
                .filter(p => p?.position === pos)
              if (rowPlayers.length === 0) return null
              return (
                <div key={pos} className="pitch-row">
                  {rowPlayers.map(player => {
                    const isSelected = selectedPlayer === player.id
                    const isSwapTarget = selectedPlayer && !selIsStarter && selectedPlayer !== player.id
                    return (
                      <div
                        key={player.id}
                        className={`pitch-player pos-${pos.toLowerCase()}${isSelected ? ' selected' : ''}${captain === player.id ? ' is-captain' : ''}${isSwapTarget ? ' swap-target' : ''}`}
                        onClick={() => handlePitchClick(player.id)}
                      >
                        {captain === player.id && <span className="captain-badge">C</span>}
                        <div className="pitch-player-shirt">{POS_NOR[player.position]}</div>
                        <div className="pitch-player-name">{shortName(player.name)}</div>
                        <button
                          className={`captain-toggle${captain === player.id ? ' active' : ''}`}
                          onClick={e => toggleCaptain(e, player.id)}
                        >C</button>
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
              {benchPlayers.map(id => {
                const player = players.find(p => p.id === id)
                const isSelected = selectedPlayer === id
                const isSwapTarget = selectedPlayer && selIsStarter && selectedPlayer !== id
                return (
                  <div
                    key={id}
                    className={`pitch-player bench pos-${player?.position.toLowerCase()}${isSelected ? ' selected' : ''}${isSwapTarget ? ' swap-target' : ''}`}
                    onClick={() => handlePitchClick(id)}
                  >
                    <div className="pitch-player-shirt">{POS_NOR[player?.position]}</div>
                    <div className="pitch-player-name">{shortName(player?.name)}</div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>

        {error && <div className="form-error save-error">{error}</div>}
        <button
          className={`save-btn${saved ? ' saved' : ''}`}
          onClick={saveSelection}
          disabled={saving}
        >
          {saving ? 'Saving...' : saved ? '✓ Saved!' : 'Save Team'}
        </button>
      </div>
    )
  }

  // ── PICK VIEW ──────────────────────────────────────────────────────────
  return (
    <div className="page team-page">
      <div className="page-header">
        <div>
          <h2 className="page-title">{gameweek?.label || 'No Active Gameweek'}</h2>
          <p className="page-sub">Pick your 8-man squad, choose 5 starters, and set your captain</p>
        </div>
        <div className="header-right">
          {myScore !== null && (
            <div className="score-badge">
              <span className="score-num">{myScore}</span>
              <span className="score-label">pts</span>
            </div>
          )}
          {squad.length === 8 && (
            <button className="secondary-btn" onClick={() => setEditMode(false)}>
              View Team
            </button>
          )}
        </div>
      </div>

      {carriedOver && (
        <div className="carryover-banner">
          Team carried over from {carriedOver} — save to confirm your selection
        </div>
      )}

      <div className="selection-status">
        <div className={`status-pill ${squad.length === 8 ? 'done' : ''}`}>Squad: {squad.length}/8</div>
        <div className={`status-pill ${starters.length === 5 ? 'done' : ''}`}>Starters: {starters.length}/5</div>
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
                    className={`player-card${inSquad ? ' in-squad' : ''}${isStarter ? ' is-starter' : ''}${isCaptain ? ' is-captain' : ''}`}
                  >
                    <div className="player-name">{player.name}</div>
                    <div className="player-actions">
                      <button
                        className={`action-btn squad-btn${inSquad ? ' active' : ''}`}
                        onClick={() => toggleSquad(player.id)}
                        title={inSquad ? 'Remove from squad' : 'Add to squad'}
                      >
                        {inSquad ? '✓ Squad' : '+ Squad'}
                      </button>
                      {inSquad && (
                        <button
                          className={`action-btn starter-btn${isStarter ? ' active' : ''}`}
                          onClick={() => toggleStarter(player.id)}
                          title={isStarter ? 'Move to bench' : 'Set as starter'}
                        >
                          {isStarter ? '▶ Starting' : '▷ Bench'}
                        </button>
                      )}
                      {isStarter && (
                        <button
                          className={`action-btn captain-btn${isCaptain ? ' active' : ''}`}
                          onClick={() => setCaptain(captain === player.id ? null : player.id)}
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
        className={`save-btn${saved ? ' saved' : ''}`}
        onClick={saveSelection}
        disabled={saving}
      >
        {saving ? 'Saving...' : saved ? '✓ Saved!' : 'Save Team'}
      </button>
    </div>
  )
}
