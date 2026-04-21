import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

const POS_LABELS = { GK: 'KEE', DEF: 'FOR', MID: 'MID', FWD: 'ANG' }

export default function PlayerStats() {
  const [aggregated, setAggregated] = useState([])
  const [teamStats, setTeamStats] = useState({ goalsFor: 0, goalsAgainst: 0 })
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState({})

  useEffect(() => { fetchStats() }, [])

  async function fetchStats() {
    const [{ data }, { data: gwData }] = await Promise.all([
      supabase.from('gameweek_stats').select('*, players(name, position)'),
      supabase.from('gameweeks').select('goals_for, goals_against'),
    ])

    if (!data) { setLoading(false); return }

    // Aggregate per player across all gameweeks
    const map = {}
    data.forEach(s => {
      const p = s.players
      if (!p) return
      if (!map[s.player_id]) {
        map[s.player_id] = {
          id: s.player_id,
          name: p.name,
          position: p.position,
          points: 0, goals: 0, penalties: 0, assists: 0, clean_sheets: 0,
          minutes: 0, yellow_cards: 0, red_cards: 0, motm: 0,
        }
      }
      map[s.player_id].points       += s.points_calculated || 0
      map[s.player_id].goals        += s.goals || 0
      map[s.player_id].penalties    += s.penalties || 0
      map[s.player_id].assists      += s.assists || 0
      map[s.player_id].clean_sheets += s.clean_sheet ? 1 : 0
      map[s.player_id].minutes      += s.minutes_played || 0
      map[s.player_id].yellow_cards += s.yellow_cards || 0
      map[s.player_id].red_cards    += s.red_cards || 0
      map[s.player_id].motm         += s.is_motm ? 1 : 0
    })

    // Team totals from match results
    const goalsFor = (gwData || []).reduce((sum, g) => sum + (g.goals_for || 0), 0)
    const goalsAgainst = (gwData || []).reduce((sum, g) => sum + (g.goals_against || 0), 0)
    setTeamStats({ goalsFor, goalsAgainst })

    setAggregated(Object.values(map))
    setLoading(false)
  }

  if (loading) return <div className="page"><p>Loading...</p></div>

  const byPoints        = [...aggregated].filter(p => p.points > 0).sort((a, b) => b.points - a.points)
  const byGoals         = [...aggregated].filter(p => p.goals > 0).sort((a, b) => b.goals - a.goals)
  const byAssists       = [...aggregated].filter(p => p.assists > 0).sort((a, b) => b.assists - a.assists)
  const byGoalsAssists  = [...aggregated]
    .map(p => ({ ...p, goals_assists: p.goals + p.assists }))
    .filter(p => p.goals_assists > 0)
    .sort((a, b) => b.goals_assists - a.goals_assists)
  const byCleanSheets   = [...aggregated].filter(p => p.clean_sheets > 0 && p.position === 'GK').sort((a, b) => b.clean_sheets - a.clean_sheets)
  const byMinutes       = [...aggregated].filter(p => p.minutes > 0).sort((a, b) => b.minutes - a.minutes)
  const byYellowCards   = [...aggregated].filter(p => p.yellow_cards > 0).sort((a, b) => b.yellow_cards - a.yellow_cards)
  const byRedCards      = [...aggregated].filter(p => p.red_cards > 0).sort((a, b) => b.red_cards - a.red_cards)
  const byMotm          = [...aggregated].filter(p => p.motm > 0).sort((a, b) => b.motm - a.motm)

  const categories = [
    { title: 'Fantasy Poeng',  data: byPoints,       key: 'points',        unit: 'pt' },
    { title: 'Toppscorer',    data: byGoals,        key: 'goals',         unit: 'mål' },
    { title: 'Assist',        data: byAssists,      key: 'assists',       unit: 'assist' },
    { title: 'Mål + Assist',  data: byGoalsAssists, key: 'goals_assists', unit: 'G+A' },
    { title: 'Rene Bur',      data: byCleanSheets,  key: 'clean_sheets',  unit: 'CS' },
    { title: 'Minutter Spilt', data: byMinutes,      key: 'minutes',      unit: 'min' },
    { title: 'Gule Kort',        data: byYellowCards, key: 'yellow_cards', unit: 'kort' },
    { title: 'Røde Kort',        data: byRedCards,    key: 'red_cards',    unit: 'kort' },
    { title: 'Dagens Kåffagutt', data: byMotm,        key: 'motm',         unit: 'ganger' },
  ]

  return (
    <div className="page stats-page">
      <div className="page-header">
        <div>
          <h2 className="page-title">Statistics</h2>
          <p className="page-sub">Season totals across all gameweeks</p>
        </div>
      </div>

      <div className="stats-categories">
        {categories.map(cat => (
          <div key={cat.title} className="section" style={{ marginBottom: open[cat.title] ? '1.5rem' : '0.5rem' }}>
            <button
              className={`section-title collapsible${open[cat.title] ? ' is-open' : ''}`}
              onClick={() => setOpen(o => ({ ...o, [cat.title]: !o[cat.title] }))}
            >
              {cat.title}
              <span className="collapse-arrow">{open[cat.title] ? '▲' : '▼'}</span>
            </button>
            {open[cat.title] && (
              cat.data.length === 0 ? (
                <div className="empty-state">No data yet</div>
              ) : (
                <div className="board">
                  {cat.data.map((player, i) => (
                    <div key={player.id} className="board-row">
                      <span className="rank">#{i + 1}</span>
                      <span className={`pos-badge ${player.position.toLowerCase()}`}>
                        {POS_LABELS[player.position]}
                      </span>
                      <span className="board-name">
                        {player.name}
                        {cat.key === 'goals' && player.penalties > 0 && (
                          <span className="board-sub">Straffemål: {player.penalties}</span>
                        )}
                      </span>
                      <span className="board-pts">{player[cat.key]}</span>
                    </div>
                  ))}
                </div>
              )
            )}
          </div>
        ))}

        <div className="section" style={{ marginBottom: open['lagsstat'] ? '1.5rem' : '0.5rem' }}>
          <button
            className={`section-title collapsible${open['lagsstat'] ? ' is-open' : ''}`}
            onClick={() => setOpen(o => ({ ...o, lagsstat: !o.lagsstat }))}
          >
            Lagsstatistikk
            <span className="collapse-arrow">{open['lagsstat'] ? '▲' : '▼'}</span>
          </button>
          {open['lagsstat'] && (
            <div className="board collapsible-board" style={{ padding: '0.75rem 1.2rem', gap: '0.5rem' }}>
              <div className="board-row">
                <span className="board-name">Mål scoret</span>
                <span className="board-pts">{teamStats.goalsFor}</span>
              </div>
              <div className="board-row">
                <span className="board-name">Mål imot</span>
                <span className="board-pts">{teamStats.goalsAgainst}</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
