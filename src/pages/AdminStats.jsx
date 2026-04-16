import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { calculatePlayerPoints } from '../lib/supabase'

export default function AdminStats() {
  const [players, setPlayers] = useState([])
  const [gameweeks, setGameweeks] = useState([])
  const [selectedGw, setSelectedGw] = useState(null)
  const [stats, setStats] = useState({})
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [scoring, setScoring] = useState(false)
  const [scoredMsg, setScoredMsg] = useState('')

  useEffect(() => { fetchData() }, [])

  async function fetchData() {
    const [{ data: playerData }, { data: gwData }] = await Promise.all([
      supabase.from('players').select('*').order('position').order('name'),
      supabase.from('gameweeks').select('*').order('number'),
    ])
    setPlayers(playerData || [])
    setGameweeks(gwData || [])
    const active = gwData?.find(g => g.is_active)
    if (active) { setSelectedGw(active.id); loadStats(active.id, playerData) }
  }

  async function loadStats(gwId, playerList = players) {
    const { data } = await supabase.from('gameweek_stats').select('*').eq('gameweek_id', gwId)
    const map = {}
    ;(playerList || players).forEach(p => {
      const existing = data?.find(s => s.player_id === p.id)
      map[p.id] = existing || {
        player_id: p.id, gameweek_id: gwId,
        minutes_played: 0, goals: 0, assists: 0,
        clean_sheet: false, yellow_cards: 0, red_cards: 0
      }
    })
    setStats(map)
  }

  function updateStat(playerId, field, value) {
    setStats(prev => ({
      ...prev,
      [playerId]: { ...prev[playerId], [field]: field === 'clean_sheet' ? value : Number(value) }
    }))
  }

  async function saveStats() {
    if (!selectedGw) return
    setSaving(true)
    const rows = Object.values(stats).map(s => ({
      ...s,
      gameweek_id: selectedGw,
      points_calculated: calculatePlayerPoints(s, players.find(p => p.id === s.player_id)?.position)
    }))

    const { error } = await supabase.from('gameweek_stats').upsert(rows, { onConflict: 'gameweek_id,player_id' })
    if (!error) { setSaved(true); setTimeout(() => setSaved(false), 2000) }
    setSaving(false)
  }

  async function calculateAllScores() {
    if (!selectedGw) return
    setScoring(true)
    setScoredMsg('')

    // Get all selections for this gameweek
    const { data: selections } = await supabase
      .from('selections')
      .select('*, players(*)')
      .eq('gameweek_id', selectedGw)

    const { data: statsData } = await supabase
      .from('gameweek_stats')
      .select('*, players(*)')
      .eq('gameweek_id', selectedGw)

    // Group selections by user
    const userMap = {}
    selections?.forEach(sel => {
      if (!userMap[sel.user_id]) userMap[sel.user_id] = []
      userMap[sel.user_id].push(sel)
    })

    const scoreRows = []
    for (const [userId, userSels] of Object.entries(userMap)) {
      let total = 0
      userSels.filter(s => s.is_starter).forEach(sel => {
        const playerStats = statsData?.find(s => s.player_id === sel.player_id)
        if (playerStats) {
          let pts = calculatePlayerPoints(playerStats, sel.players.position)
          if (sel.is_captain) pts *= 2
          total += pts
        }
      })
      scoreRows.push({ user_id: userId, gameweek_id: selectedGw, points: total })
    }

    await supabase.from('gameweek_scores').upsert(scoreRows, { onConflict: 'user_id,gameweek_id' })

    // Update total points on profiles
    const { data: allScores } = await supabase.from('gameweek_scores').select('user_id, points')
    const totals = {}
    allScores?.forEach(s => { totals[s.user_id] = (totals[s.user_id] || 0) + s.points })
    for (const [uid, pts] of Object.entries(totals)) {
      await supabase.from('profiles').update({ total_points: pts }).eq('id', uid)
    }

    setScoredMsg(`✓ Scored ${scoreRows.length} managers!`)
    setScoring(false)
  }

  const POSITIONS = ['GK', 'DEF', 'MID', 'FWD']

  return (
    <div className="page admin-page">
      <div className="page-header">
        <div>
          <h2 className="page-title">Admin — Enter Stats</h2>
          <p className="page-sub">Enter player stats, then calculate scores</p>
        </div>
        <div className="admin-gw-select">
          <select
            value={selectedGw || ''}
            onChange={e => { setSelectedGw(e.target.value); loadStats(e.target.value) }}
          >
            {gameweeks.map(gw => (
              <option key={gw.id} value={gw.id}>{gw.label}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="stats-table-wrapper">
        <table className="stats-table">
          <thead>
            <tr>
              <th>Player</th>
              <th>Pos</th>
              <th>Mins</th>
              <th>Goals</th>
              <th>Assists</th>
              <th>CS</th>
              <th>Yellow</th>
              <th>Red</th>
              <th>Pts</th>
            </tr>
          </thead>
          <tbody>
            {POSITIONS.map(pos =>
              players.filter(p => p.position === pos).map(player => {
                const s = stats[player.id] || {}
                const pts = calculatePlayerPoints(s, pos)
                return (
                  <tr key={player.id}>
                    <td className="player-name-cell">{player.name}</td>
                    <td><span className={`pos-badge ${pos.toLowerCase()}`}>{pos}</span></td>
                    <td>
                      <input type="number" min="0" max="90" value={s.minutes_played || 0}
                        onChange={e => updateStat(player.id, 'minutes_played', e.target.value)} />
                    </td>
                    <td>
                      <input type="number" min="0" value={s.goals || 0}
                        onChange={e => updateStat(player.id, 'goals', e.target.value)} />
                    </td>
                    <td>
                      <input type="number" min="0" value={s.assists || 0}
                        onChange={e => updateStat(player.id, 'assists', e.target.value)} />
                    </td>
                    <td>
                      <input type="checkbox" checked={s.clean_sheet || false}
                        onChange={e => updateStat(player.id, 'clean_sheet', e.target.checked)} />
                    </td>
                    <td>
                      <input type="number" min="0" max="2" value={s.yellow_cards || 0}
                        onChange={e => updateStat(player.id, 'yellow_cards', e.target.value)} />
                    </td>
                    <td>
                      <input type="number" min="0" max="1" value={s.red_cards || 0}
                        onChange={e => updateStat(player.id, 'red_cards', e.target.value)} />
                    </td>
                    <td className={`pts-cell ${pts > 0 ? 'positive' : ''}`}>{pts}</td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="admin-actions">
        <button className={`save-btn ${saved ? 'saved' : ''}`} onClick={saveStats} disabled={saving}>
          {saving ? 'Saving...' : saved ? '✓ Stats Saved!' : 'Save Stats'}
        </button>
        <button className="score-btn" onClick={calculateAllScores} disabled={scoring}>
          {scoring ? 'Calculating...' : 'Calculate All Scores'}
        </button>
        {scoredMsg && <span className="scored-msg">{scoredMsg}</span>}
      </div>

      <div className="points-legend">
        <h4>Points Rules</h4>
        <div className="legend-grid">
          <span>Played at all</span><span>+1</span>
          <span>60+ mins played</span><span>+1</span>
          <span>Goal (FWD)</span><span>+4</span>
          <span>Goal (MID)</span><span>+5</span>
          <span>Goal (DEF/GK)</span><span>+6</span>
          <span>Assist</span><span>+3</span>
          <span>Clean sheet (DEF/GK)</span><span>+4</span>
          <span>Clean sheet (MID)</span><span>+1</span>
          <span>Yellow card</span><span>-1</span>
          <span>Red card</span><span>-3</span>
          <span>Captain</span><span>×2</span>
        </div>
      </div>
    </div>
  )
}
