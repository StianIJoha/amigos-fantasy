import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { calculatePlayerPoints } from '../lib/supabase'

const POSITIONS = ['GK', 'DEF', 'MID', 'FWD']

export default function AdminStats() {
  const [adminTab, setAdminTab] = useState('stats')

  // ── Stats state ────────────────────────────────────────────────────────
  const [players, setPlayers] = useState([])
  const [gameweeks, setGameweeks] = useState([])
  const [selectedGw, setSelectedGw] = useState(null)
  const [stats, setStats] = useState({})
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [scoring, setScoring] = useState(false)
  const [scoredMsg, setScoredMsg] = useState('')
  const [gwScores, setGwScores] = useState([])
  const [profiles, setProfiles] = useState([])
  const [motmPlayerId, setMotmPlayerId] = useState(null)

  // ── Gameweeks state ────────────────────────────────────────────────────
  const [newLabel, setNewLabel] = useState('')
  const [newDeadline, setNewDeadline] = useState('')
  const [creatingGw, setCreatingGw] = useState(false)
  const [gwMsg, setGwMsg] = useState('')
  const [settingActive, setSettingActive] = useState(null)

  useEffect(() => { fetchData() }, [])

  async function fetchData() {
    const [{ data: playerData }, { data: gwData }, { data: profileData }] = await Promise.all([
      supabase.from('players').select('*').order('position').order('name'),
      supabase.from('gameweeks').select('*').order('number'),
      supabase.from('profiles').select('id, display_name'),
    ])
    setPlayers(playerData || [])
    setGameweeks(gwData || [])
    setProfiles(profileData || [])
    const active = gwData?.find(g => g.is_active)
    if (active) { setSelectedGw(active.id); loadStats(active.id, playerData); loadGwScores(active.id) }
    // Pre-fill new gameweek label
    const nextNum = (gwData?.length || 0) + 1
    setNewLabel(`Gameweek ${nextNum}`)
  }

  // ── Stats functions ────────────────────────────────────────────────────
  async function loadGwScores(gwId) {
    const { data } = await supabase
      .from('gameweek_scores')
      .select('id, user_id, points, excluded_from_standings')
      .eq('gameweek_id', gwId)
      .order('points', { ascending: false })
    setGwScores(data || [])
  }

  async function toggleExclusion(scoreId, current) {
    await supabase
      .from('gameweek_scores')
      .update({ excluded_from_standings: !current })
      .eq('id', scoreId)
    setGwScores(prev => prev.map(s => s.id === scoreId ? { ...s, excluded_from_standings: !current } : s))
    await recalcTotals()
  }

  async function recalcTotals() {
    const { data: allScores } = await supabase
      .from('gameweek_scores')
      .select('user_id, points')
      .eq('excluded_from_standings', false)
    const totals = {}
    allScores?.forEach(s => { totals[s.user_id] = (totals[s.user_id] || 0) + s.points })
    for (const [uid, pts] of Object.entries(totals)) {
      await supabase.from('profiles').update({ total_points: pts }).eq('id', uid)
    }
  }

  async function loadStats(gwId, playerList = players) {
    const { data } = await supabase.from('gameweek_stats').select('*').eq('gameweek_id', gwId)
    const map = {}
    let foundMotm = null
    ;(playerList || players).forEach(p => {
      const existing = data?.find(s => s.player_id === p.id)
      map[p.id] = existing || {
        player_id: p.id, gameweek_id: gwId,
        minutes_played: 0, goals: 0, assists: 0, penalties: 0,
        penalties_missed: 0, yellow_cards: 0, red_cards: 0, penalty_saves: 0,
        position_override: null
      }
      if (existing?.is_motm) foundMotm = p.id
    })
    setStats(map)
    setMotmPlayerId(foundMotm)
  }

  function updateStat(playerId, field, value) {
    const stringFields = field === 'clean_sheet' || field === 'position_override'
    setStats(prev => ({
      ...prev,
      [playerId]: { ...prev[playerId], [field]: stringFields ? value : Number(value) }
    }))
  }

  async function saveStats() {
    if (!selectedGw) return
    setSaving(true)
    setScoredMsg('')
    const goalsAgainst = gameweeks.find(g => g.id === selectedGw)?.goals_against ?? null
    const rows = Object.values(stats).map(s => {
      const effectivePosition = s.position_override || players.find(p => p.id === s.player_id)?.position
      return {
        player_id: s.player_id,
        gameweek_id: selectedGw,
        minutes_played: s.minutes_played,
        goals: s.goals,
        assists: s.assists,
        penalties: s.penalties,
        penalties_missed: s.penalties_missed || 0,
        penalty_saves: s.penalty_saves || 0,
        position_override: s.position_override || null,
        clean_sheet: goalsAgainst === 0 && s.minutes_played > 0,
        is_motm: s.player_id === motmPlayerId,
        yellow_cards: s.yellow_cards,
        red_cards: s.red_cards,
        points_calculated: calculatePlayerPoints({ ...s, is_motm: s.player_id === motmPlayerId }, effectivePosition, goalsAgainst)
      }
    })
    const { error } = await supabase.from('gameweek_stats').upsert(rows, { onConflict: 'gameweek_id,player_id' })
    if (error) setSaveError(error.message)
    else { setSaveError(''); setSaved(true); setTimeout(() => setSaved(false), 2000) }
    setSaving(false)
  }

  async function calculateAllScores() {
    if (!selectedGw) return
    setScoring(true)
    setScoredMsg('')
    const goalsAgainst = gameweeks.find(g => g.id === selectedGw)?.goals_against ?? null

    await supabase.rpc('carry_over_missing_selections', { current_gw_id: selectedGw })

    const [{ data: selections }, { data: statsData }, { data: tcChipRows }, { data: bbChipRows }] = await Promise.all([
      supabase.from('selections').select('*, players(*)').eq('gameweek_id', selectedGw),
      supabase.from('gameweek_stats').select('*, players(*)').eq('gameweek_id', selectedGw),
      supabase.from('user_chips').select('user_id').eq('chip_name', 'triple_captain').eq('gameweek_id', selectedGw),
      supabase.from('user_chips').select('user_id').eq('chip_name', 'bench_boost').eq('gameweek_id', selectedGw),
    ])
    const tripleCapUsers = new Set((tcChipRows || []).map(r => r.user_id))
    const benchBoostUsers = new Set((bbChipRows || []).map(r => r.user_id))

    const userMap = {}
    selections?.forEach(sel => {
      if (!userMap[sel.user_id]) userMap[sel.user_id] = []
      userMap[sel.user_id].push(sel)
    })

    const scoreRows = []
    for (const [userId, userSels] of Object.entries(userMap)) {
      let total = 0

      const starterSels = userSels.filter(s => s.is_starter)
      const benchSels = userSels
        .filter(s => !s.is_starter)
        .sort((a, b) => (a.bench_order || 99) - (b.bench_order || 99))

      if (benchBoostUsers.has(userId)) {
        // Bench Boost: all 8 players count, no auto-subs
        for (const sel of [...starterSels, ...benchSels]) {
          const playerStats = statsData?.find(s => s.player_id === sel.player_id)
          if (!playerStats) continue
          let pts = calculatePlayerPoints(playerStats, playerStats.position_override || sel.players.position, goalsAgainst)
          if (sel.is_captain) pts *= tripleCapUsers.has(userId) ? 3 : 2
          total += pts
        }
      } else {
        // Normal scoring: starters only, with auto-sub fallback
        const subbedIn = new Set()
        const effectivePositions = starterSels.map(sel => sel.players.position)

        for (let i = 0; i < starterSels.length; i++) {
          const sel = starterSels[i]
          const playerStats = statsData?.find(s => s.player_id === sel.player_id)
          const minutesPlayed = playerStats?.minutes_played ?? null

          if (minutesPlayed === 0 || minutesPlayed === null) {
            for (const benchSel of benchSels) {
              if (subbedIn.has(benchSel.player_id)) continue
              const benchStats = statsData?.find(s => s.player_id === benchSel.player_id)
              if (!benchStats || benchStats.minutes_played === 0) continue
              if (benchSel.players.position !== 'GK') {
                const posCount = effectivePositions.filter((pos, idx) => idx !== i && pos === benchSel.players.position).length
                if (posCount >= 2) continue
              }
              if (sel.players.position !== 'GK' && benchSel.players.position !== sel.players.position) {
                const remainingAtVacated = effectivePositions.filter((pos, idx) => idx !== i && pos === sel.players.position).length
                if (remainingAtVacated < 1) continue
              }
              effectivePositions[i] = benchSel.players.position
              total += calculatePlayerPoints(benchStats, benchStats.position_override || benchSel.players.position, goalsAgainst)
              subbedIn.add(benchSel.player_id)
              break
            }
          } else if (playerStats) {
            let pts = calculatePlayerPoints(playerStats, playerStats.position_override || sel.players.position, goalsAgainst)
            if (sel.is_captain) pts *= tripleCapUsers.has(userId) ? 3 : 2
            total += pts
          }
        }
      }

      scoreRows.push({ user_id: userId, gameweek_id: selectedGw, points: total })
    }

    const { data: excluded } = await supabase
      .from('gameweek_scores')
      .select('user_id')
      .eq('gameweek_id', selectedGw)
      .eq('excluded_from_standings', true)
    const excludedIds = new Set((excluded || []).map(r => r.user_id))
    const allRows = scoreRows.map(r => ({
      ...r,
      excluded_from_standings: excludedIds.has(r.user_id)
    }))

    await supabase.from('gameweek_scores').upsert(allRows, { onConflict: 'user_id,gameweek_id' })
    await recalcTotals()
    await loadGwScores(selectedGw)

    setScoredMsg(`✓ Scored ${filteredRows.length} managers!`)
    setScoring(false)
  }

  // ── Gameweek management functions ──────────────────────────────────────
  async function createGameweek() {
    if (!newLabel.trim()) return
    setCreatingGw(true)
    setGwMsg('')
    const nextNum = gameweeks.length + 1
    const { error } = await supabase.from('gameweeks').insert({
      number: nextNum,
      label: newLabel.trim(),
      deadline: newDeadline ? new Date(newDeadline).toISOString() : null,
      is_active: false,
    })
    if (error) {
      setGwMsg(`Error: ${error.message}`)
    } else {
      const { data: gwData } = await supabase.from('gameweeks').select('*').order('number')
      setGameweeks(gwData || [])
      const nextNextNum = (gwData?.length || 0) + 1
      setNewLabel(`Gameweek ${nextNextNum}`)
      setNewDeadline('')
      setGwMsg('✓ Gameweek created!')
      setTimeout(() => setGwMsg(''), 3000)
    }
    setCreatingGw(false)
  }

  async function setActiveGameweek(gwId) {
    setSettingActive(gwId)
    // Deactivate all, then activate selected
    await supabase.from('gameweeks').update({ is_active: false }).gte('number', 0)
    await supabase.from('gameweeks').update({ is_active: true }).eq('id', gwId)
    const { data: gwData } = await supabase.from('gameweeks').select('*').order('number')
    setGameweeks(gwData || [])
    setSelectedGw(gwId)
    loadStats(gwId)
    setSettingActive(null)
  }

  async function deleteGameweek(gwId) {
    if (!confirm('Delete this gameweek? This will also delete all stats and scores for it.')) return
    await supabase.from('gameweeks').delete().eq('id', gwId)
    setGameweeks(prev => prev.filter(g => g.id !== gwId))
  }

  async function updateDeadline(gwId, deadline) {
    const utc = deadline ? new Date(deadline).toISOString() : null
    await supabase.from('gameweeks').update({ deadline: utc }).eq('id', gwId)
    setGameweeks(prev => prev.map(g => g.id === gwId ? { ...g, deadline: utc } : g))
  }

  async function updateResult(gwId, field, value) {
    await supabase.from('gameweeks').update({ [field]: value }).eq('id', gwId)
    setGameweeks(prev => prev.map(g => g.id === gwId ? { ...g, [field]: value } : g))
  }

  function toLocalInputValue(utcString) {
    if (!utcString) return ''
    const date = new Date(utcString)
    const offset = date.getTimezoneOffset() * 60000
    return new Date(date - offset).toISOString().slice(0, 16)
  }

  function formatDeadline(dt) {
    if (!dt) return '—'
    return new Date(dt).toLocaleString('no-NO', {
      day: 'numeric', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit'
    })
  }

  return (
    <div className="page admin-page">
      <div className="page-header">
        <div>
          <h2 className="page-title">Admin</h2>
        </div>
      </div>

      <div className="admin-tabs">
        <button
          className={`admin-tab-btn ${adminTab === 'stats' ? 'active' : ''}`}
          onClick={() => setAdminTab('stats')}
        >Stats Entry</button>
        <button
          className={`admin-tab-btn ${adminTab === 'gameweeks' ? 'active' : ''}`}
          onClick={() => setAdminTab('gameweeks')}
        >Gameweeks</button>
      </div>

      {/* ── STATS TAB ── */}
      {adminTab === 'stats' && (
        <>
          <div className="admin-gw-select" style={{ marginBottom: '1.5rem' }}>
            <select
              value={selectedGw || ''}
              onChange={e => { setSelectedGw(e.target.value); loadStats(e.target.value); loadGwScores(e.target.value) }}
            >
              {gameweeks.map(gw => (
                <option key={gw.id} value={gw.id}>{gw.label}{gw.is_active ? ' (active)' : ''}</option>
              ))}
            </select>
          </div>

          <div className="stats-table-wrapper">
            <table className="stats-table">
              <thead>
                <tr>
                  <th>Player</th><th>Pos</th><th>Played</th><th>Mins</th><th>Goals</th><th>Pens</th><th>PM</th>
                  <th>Assists</th><th>PS</th><th>BB</th><th>Yellow</th><th>Red</th><th>Pts</th>
                </tr>
              </thead>
              <tbody>
                {POSITIONS.map(pos =>
                  players.filter(p => p.position === pos).map(player => {
                    const s = stats[player.id] || {}
                    const effectivePos = s.position_override || pos
                    const pts = calculatePlayerPoints({ ...s, is_motm: player.id === motmPlayerId }, effectivePos, gameweeks.find(g => g.id === selectedGw)?.goals_against ?? null)
                    return (
                      <tr key={player.id}>
                        <td className="player-name-cell">{player.name}</td>
                        <td><span className={`pos-badge ${pos.toLowerCase()}`}>{pos}</span></td>
                        <td>
                          <select
                            className={`pos-override-select${effectivePos !== pos ? ' overridden' : ''}`}
                            value={effectivePos}
                            onChange={e => updateStat(player.id, 'position_override', e.target.value === pos ? null : e.target.value)}
                          >
                            {POSITIONS.map(p => <option key={p} value={p}>{p}</option>)}
                          </select>
                        </td>
                        <td><input type="number" min="0" max="90" value={s.minutes_played || 0}
                          onChange={e => updateStat(player.id, 'minutes_played', e.target.value)} /></td>
                        <td><input type="number" min="0" value={s.goals || 0}
                          onChange={e => updateStat(player.id, 'goals', e.target.value)} /></td>
                        <td><input type="number" min="0" value={s.penalties || 0}
                          onChange={e => updateStat(player.id, 'penalties', e.target.value)} /></td>
                        <td><input type="number" min="0" value={s.penalties_missed || 0}
                          onChange={e => updateStat(player.id, 'penalties_missed', e.target.value)} /></td>
                        <td><input type="number" min="0" value={s.assists || 0}
                          onChange={e => updateStat(player.id, 'assists', e.target.value)} /></td>
                        <td>{pos === 'GK'
                          ? <input type="number" min="0" value={s.penalty_saves || 0}
                              onChange={e => updateStat(player.id, 'penalty_saves', e.target.value)} />
                          : <span style={{ color: 'var(--text-muted, #888)' }}>—</span>
                        }</td>
                        <td>
                          <button
                            className={`motm-btn${motmPlayerId === player.id ? ' active' : ''}`}
                            onClick={() => setMotmPlayerId(motmPlayerId === player.id ? null : player.id)}
                            title="Dagens Kåffagutt"
                          >★</button>
                        </td>
                        <td><input type="number" min="0" max="2" value={s.yellow_cards || 0}
                          onChange={e => updateStat(player.id, 'yellow_cards', e.target.value)} /></td>
                        <td><input type="number" min="0" max="1" value={s.red_cards || 0}
                          onChange={e => updateStat(player.id, 'red_cards', e.target.value)} /></td>
                        <td className={`pts-cell ${pts > 0 ? 'positive' : ''}`}>{pts}</td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>

          {saveError && <div className="form-error save-error">{saveError}</div>}
          <div className="admin-actions">
            <button className={`save-btn ${saved ? 'saved' : ''}`} onClick={saveStats} disabled={saving}>
              {saving ? 'Saving...' : saved ? '✓ Stats Saved!' : 'Save Stats'}
            </button>
            <button className="score-btn" onClick={calculateAllScores} disabled={scoring}>
              {scoring ? 'Calculating...' : 'Calculate All Scores'}
            </button>
            {scoredMsg && <span className="scored-msg">{scoredMsg}</span>}
          </div>

          {gwScores.length > 0 && (
            <div className="gw-scores-admin">
              <h4>Gameweek Scores</h4>
              <div className="gw-scores-list">
                {gwScores.map(s => {
                  const profile = profiles.find(p => p.id === s.user_id)
                  return (
                    <div key={s.id} className={`gw-score-row ${s.excluded_from_standings ? 'excluded' : ''}`}>
                      <span className="gw-score-name">{profile?.display_name || 'Unknown'}</span>
                      <span className="gw-score-pts">{s.points} pts</span>
                      <button
                        className={`exclude-btn ${s.excluded_from_standings ? 'excluded' : ''}`}
                        onClick={() => toggleExclusion(s.id, s.excluded_from_standings)}
                        title={s.excluded_from_standings ? 'Re-include in standings' : 'Exclude from standings'}
                      >
                        {s.excluded_from_standings ? 'Excluded' : 'Exclude'}
                      </button>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          <div className="points-legend">
            <h4>Points Rules</h4>
            <div className="legend-grid">
              <span>Played at all</span><span>+1</span>
              <span>60+ mins played</span><span>+1</span>
              <span>Goal (FWD)</span><span>+4</span>
              <span>Goal (MID)</span><span>+5</span>
              <span>Goal (DEF/GK)</span><span>+6</span>
              <span>Assist</span><span>+3</span>
              <span>Dagens Kåffagutt</span><span>+2</span>
              <span>Penalty save (GK)</span><span>+5</span>
              <span>Clean sheet GK/DEF (0 conceded)</span><span>+4</span>
              <span>Goal conceded (GK/DEF)</span><span>-1</span>
              <span>Clean sheet (MID)</span><span>+1</span>
              <span>Yellow card</span><span>-1</span>
              <span>Red card</span><span>-2</span>
              <span>Penalty missed</span><span>-2</span>
              <span>Captain</span><span>×2</span>
            </div>
          </div>
        </>
      )}

      {/* ── GAMEWEEKS TAB ── */}
      {adminTab === 'gameweeks' && (
        <>
          <div className="gw-table-wrapper">
          <div className="gw-list">
            <div className="gw-list-header">
              <span className="gw-col-num">#</span>
              <span className="gw-col-label">Label</span>
              <span className="gw-col-deadline">Deadline</span>
              <span className="gw-col-status">Status</span>
              <span className="gw-col-actions">Actions</span>
            </div>
            {gameweeks.map(gw => (
              <div key={gw.id} className="gw-entry">
                <div className="gw-list-row">
                  <span className="gw-col-num">{gw.number}</span>
                  <span className="gw-col-label">{gw.label}</span>
                  <span className="gw-col-deadline">
                    <input
                      type="datetime-local"
                      className="deadline-input"
                      defaultValue={toLocalInputValue(gw.deadline)}
                      onBlur={e => updateDeadline(gw.id, e.target.value)}
                    />
                  </span>
                  <span className="gw-col-status">
                    {gw.is_active
                      ? <span className="active-badge">Active</span>
                      : <span className="inactive-badge">—</span>
                    }
                  </span>
                  <span className="gw-col-actions">
                    {!gw.is_active && (
                      <button
                        className="set-active-btn"
                        onClick={() => setActiveGameweek(gw.id)}
                        disabled={settingActive === gw.id}
                      >
                        {settingActive === gw.id ? '...' : 'Set Active'}
                      </button>
                    )}
                    {!gw.is_active && (
                      <button
                        className="delete-gw-btn"
                        onClick={() => deleteGameweek(gw.id)}
                      >
                        Delete
                      </button>
                    )}
                  </span>
                </div>
                <div className="gw-result-row">
                  <span className="gw-result-label">Resultat</span>
                  <input
                    type="text"
                    className="result-opponent-input"
                    placeholder="Motstander"
                    defaultValue={gw.opponent || ''}
                    onBlur={e => updateResult(gw.id, 'opponent', e.target.value || null)}
                  />
                  <div className="result-score-entry">
                    <input
                      type="number" min="0"
                      className="result-goals-input"
                      defaultValue={gw.goals_for ?? ''}
                      onBlur={e => updateResult(gw.id, 'goals_for', e.target.value === '' ? null : Number(e.target.value))}
                    />
                    <span className="result-dash">–</span>
                    <input
                      type="number" min="0"
                      className="result-goals-input"
                      defaultValue={gw.goals_against ?? ''}
                      onBlur={e => updateResult(gw.id, 'goals_against', e.target.value === '' ? null : Number(e.target.value))}
                    />
                  </div>
                  <label className="result-home-label">
                    <input
                      type="checkbox"
                      checked={gw.is_home !== false}
                      onChange={e => updateResult(gw.id, 'is_home', e.target.checked)}
                    />
                    Hjemme
                  </label>
                </div>
              </div>
            ))}
          </div>
          </div>

          <div className="gw-create-form">
            <h3 className="section-title">Create New Gameweek</h3>
            <div className="gw-form-fields">
              <div className="field">
                <label>Label</label>
                <input
                  type="text"
                  value={newLabel}
                  onChange={e => setNewLabel(e.target.value)}
                  placeholder="e.g. Gameweek 2"
                />
              </div>
              <div className="field">
                <label>Deadline</label>
                <input
                  type="datetime-local"
                  value={newDeadline}
                  onChange={e => setNewDeadline(e.target.value)}
                />
              </div>
            </div>
            <button className="score-btn" onClick={createGameweek} disabled={creatingGw}>
              {creatingGw ? 'Creating...' : 'Create Gameweek'}
            </button>
            {gwMsg && <span className="scored-msg" style={{ marginLeft: '1rem' }}>{gwMsg}</span>}
          </div>
        </>
      )}
    </div>
  )
}
