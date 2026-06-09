import { useEffect, useRef, useState } from 'react'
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
  const [activeGw, setActiveGw] = useState(null)
  const [allGameweeks, setAllGameweeks] = useState([])
  const [selectedGw, setSelectedGw] = useState(null)
  const [squad, setSquad] = useState([])
  const [starters, setStarters] = useState([])
  const [captains, setCaptains] = useState([])
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  const errorRef = useRef(null)
  const [myScore, setMyScore] = useState(null)
  const [editMode, setEditMode] = useState(false)
  const [selectedPlayer, setSelectedPlayer] = useState(null)
  const [carriedOver, setCarriedOver] = useState(null)
  const [noTeam, setNoTeam] = useState(false)
  const [playerPoints, setPlayerPoints] = useState({})
  const [playerMinutes, setPlayerMinutes] = useState({})
  const [benchOrder, setBenchOrder] = useState([]) // ordered array of bench player IDs
  const [playerForm, setPlayerForm] = useState({})
  const [pickedPct, setPickedPct] = useState({})
  const [modalPlayer, setModalPlayer] = useState(null)
  const [userChips, setUserChips] = useState([])

  const isHistorical = selectedGw && activeGw && selectedGw.id !== activeGw.id
  const tcChip = userChips.find(c => c.chip_name === 'triple_captain') ?? null
  const dcChip = userChips.find(c => c.chip_name === 'double_captain') ?? null
  const bbChip = userChips.find(c => c.chip_name === 'bench_boost') ?? null
  const tripleCapActive = tcChip?.gameweek_id === activeGw?.id
  const tcUsedElsewhere = !!tcChip && !tripleCapActive
  const dcActive = dcChip?.gameweek_id === activeGw?.id
  const dcUsedElsewhere = !!dcChip && !dcActive
  const bbActive = bbChip?.gameweek_id === activeGw?.id
  const bbUsedElsewhere = !!bbChip && !bbActive
  const maxCaptains = dcActive ? 2 : 1
  const captainMultiplier = tcChip?.gameweek_id === selectedGw?.id ? 3 : 2
  const chipUsedInSelectedGw = userChips.find(c => c.gameweek_id === selectedGw?.id) ?? null
  const isLocked = !isHistorical && activeGw?.deadline && new Date() >= new Date(activeGw.deadline)
  const showTeamView = squad.length === 8 && (!editMode || isLocked)

  const [countdown, setCountdown] = useState('')
  const [pointsOpen, setPointsOpen] = useState(false)

  useEffect(() => {
    if (!activeGw?.deadline) { setCountdown(''); return }

    function tick() {
      const diff = new Date(activeGw.deadline) - new Date()
      if (diff <= 0) { setCountdown('Deadline passed'); return }

      const d = Math.floor(diff / 86400000)
      const h = Math.floor((diff % 86400000) / 3600000)
      const m = Math.floor((diff % 3600000) / 60000)
      const s = Math.floor((diff % 60000) / 1000)

      if (d > 0) setCountdown(`${d}d ${h}h ${m}m`)
      else if (h > 0) setCountdown(`${h}h ${m}m ${s}s`)
      else setCountdown(`${m}m ${s}s`)
    }

    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [activeGw])

  function formatDeadline(deadline) {
    const date = new Date(deadline)
    const days = ['Søn', 'Man', 'Tir', 'Ons', 'Tor', 'Fre', 'Lør']
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Des']
    const h = String(date.getHours()).padStart(2, '0')
    const m = String(date.getMinutes()).padStart(2, '0')
    return `${days[date.getDay()]} ${date.getDate()} ${months[date.getMonth()]} ${h}:${m}`
  }

  useEffect(() => {
    if (error && errorRef.current) {
      errorRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  }, [error])

  useEffect(() => { fetchData() }, [user])

  async function fetchData() {
    const [{ data: playerData }, { data: gwData }, { data: gwsData }, { data: allStats }, { data: chipData }] = await Promise.all([
      supabase.from('players').select('*').order('position').order('name'),
      supabase.from('gameweeks').select('*').eq('is_active', true).single(),
      supabase.from('gameweeks').select('*').order('number', { ascending: false }),
      supabase.from('gameweek_stats').select('player_id, gameweek_id, points_calculated, minutes_played'),
      supabase.from('user_chips').select('*').eq('user_id', user.id),
    ])

    setPlayers(playerData || [])
    setActiveGw(gwData)
    setAllGameweeks(gwsData || [])
    setSelectedGw(gwData)
    setUserChips(chipData || [])

    // Compute form: average points over last 3 GWs the player actually played in
    if (allStats?.length && gwsData?.length && gwData) {
      const form = {}
      ;(playerData || []).forEach(p => {
        const playedStats = allStats
          .filter(s => s.player_id === p.id && s.minutes_played > 0)
          .map(s => ({ ...s, gwNumber: gwsData.find(g => g.id === s.gameweek_id)?.number ?? 0 }))
          .filter(s => s.gwNumber < gwData.number)
          .sort((a, b) => b.gwNumber - a.gwNumber)
          .slice(0, 3)

        if (playedStats.length > 0) {
          const total = playedStats.reduce((sum, s) => sum + (s.points_calculated || 0), 0)
          form[p.id] = total / playedStats.length
        } else {
          form[p.id] = null
        }
      })
      setPlayerForm(form)
    }

    // Compute % picked: based on selections from the GW immediately before the active one
    if (gwsData?.length && gwData) {
      const lastGw = gwsData
        .filter(g => g.number < gwData.number)
        .sort((a, b) => b.number - a.number)[0]
      if (lastGw) {
        const { data: gwSels } = await supabase
          .from('selections')
          .select('player_id, user_id')
          .eq('gameweek_id', lastGw.id)
        if (gwSels?.length) {
          const totalTeams = new Set(gwSels.map(s => s.user_id)).size
          const pct = {}
          ;(playerData || []).forEach(p => {
            const count = gwSels.filter(s => s.player_id === p.id).length
            pct[p.id] = totalTeams > 0 ? Math.round(count / totalTeams * 100) : 0
          })
          setPickedPct(pct)
        }
      }
    }

    if (gwData) {
      await loadSelectionsForGw(gwData, user.id, gwsData || [], gwData)
    }
  }

  async function loadSelectionsForGw(gw, uid, gws, activeGwOverride) {
    setNoTeam(false)
    setCarriedOver(null)
    setSquad([])
    setStarters([])
    setCaptains([])
    setMyScore(null)
    setPlayerPoints({})
    setPlayerMinutes({})
    setBenchOrder([])

    const [{ data: selData }, { data: statsData }] = await Promise.all([
      supabase.from('selections').select('*').eq('user_id', uid).eq('gameweek_id', gw.id),
      supabase.from('gameweek_stats').select('player_id, points_calculated, minutes_played').eq('gameweek_id', gw.id),
    ])

    const effectiveActiveGw = activeGwOverride ?? activeGw
    const isActive = effectiveActiveGw ? gw.id === effectiveActiveGw.id : false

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

    if (selData?.length) {
      setSquad(selData.map(s => s.player_id))
      setStarters(selData.filter(s => s.is_starter).map(s => s.player_id))
      setCaptains(selData.filter(s => s.is_captain).map(s => s.player_id))
      const benchSels = selData.filter(s => !s.is_starter).sort((a, b) => (a.bench_order || 99) - (b.bench_order || 99))
      setBenchOrder(benchSels.map(s => s.player_id))
    } else if (isActive) {
      // Active GW with no selections — carry over from previous
      const allGws = gws || allGameweeks
      const prevGw = allGws.filter(g => g.number < gw.number).sort((a, b) => b.number - a.number)[0]
      if (prevGw) {
        const { data: prevSels } = await supabase
          .from('selections')
          .select('*')
          .eq('user_id', uid)
          .eq('gameweek_id', prevGw.id)

        if (prevSels?.length) {
          setSquad(prevSels.map(s => s.player_id))
          setStarters(prevSels.filter(s => s.is_starter).map(s => s.player_id))
          setCaptains(prevSels.filter(s => s.is_captain).map(s => s.player_id).slice(0, 1))
          const benchSels = prevSels.filter(s => !s.is_starter).sort((a, b) => (a.bench_order || 99) - (b.bench_order || 99))
          setBenchOrder(benchSels.map(s => s.player_id))
          setCarriedOver(prevGw.label)
        }
      }
    } else {
      setNoTeam(true)
    }

    const { data: scoreData } = await supabase
      .from('gameweek_scores')
      .select('points')
      .eq('user_id', uid)
      .eq('gameweek_id', gw.id)
      .single()
    if (scoreData) setMyScore(scoreData.points)
  }

  async function handleGwNav(direction) {
    const idx = allGameweeks.findIndex(g => g.id === selectedGw.id)
    const next = allGameweeks[idx + direction]
    if (!next) return
    setEditMode(false)
    setSelectedPlayer(null)
    setError('')
    setSelectedGw(next)
    await loadSelectionsForGw(next, user.id, allGameweeks)
  }

  // ── Pick mode ──────────────────────────────────────────────────────────
  function toggleSquad(playerId) {
    if (squad.includes(playerId)) {
      setSquad(squad.filter(id => id !== playerId))
      setStarters(starters.filter(id => id !== playerId))
      setBenchOrder(prev => prev.filter(id => id !== playerId))
      setCaptains(prev => prev.filter(id => id !== playerId))
    } else {
      if (squad.length >= 8) return
      setSquad([...squad, playerId])
      setBenchOrder(prev => [...prev, playerId])
    }
  }

  function toggleStarter(playerId) {
    if (!squad.includes(playerId)) return
    if (starters.includes(playerId)) {
      setStarters(starters.filter(id => id !== playerId))
      setBenchOrder(prev => [...prev, playerId])
      setCaptains(prev => prev.filter(id => id !== playerId))
    } else {
      if (starters.length >= 5) return
      setStarters([...starters, playerId])
      setBenchOrder(prev => prev.filter(id => id !== playerId))
    }
  }

  // ── Pitch view ─────────────────────────────────────────────────────────
  function handlePitchClick(playerId) {
    if (isHistorical || isLocked) return
    setError('')
    const isStarter = starters.includes(playerId)

    if (!selectedPlayer) {
      if (!isStarter && starters.length < 5) {
        setStarters(prev => [...prev, playerId])
        setBenchOrder(prev => prev.filter(id => id !== playerId))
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

      const newStarters = starters.filter(id => id !== movingToBench).concat(movingToStarters)
      const newStarterPlayers = newStarters.map(id => players.find(p => p.id === id))
      for (const pos of ['DEF', 'MID', 'FWD']) {
        if (newStarterPlayers.filter(p => p?.position === pos).length > 2) {
          setError(`Max 2 ${POSITION_LABELS[pos]}s in your starting XI`)
          setSelectedPlayer(null)
          return
        }
      }

      setError('')
      setStarters(newStarters)
      setBenchOrder(prev => [...prev.filter(id => id !== movingToStarters), movingToBench])
      setCaptains(prev => prev.filter(id => id !== movingToBench))
      setSelectedPlayer(null)
      return
    }

    // Both on bench — swap bench priority order
    if (!selIsStarter && !isStarter) {
      const idxA = benchOrder.indexOf(selectedPlayer)
      const idxB = benchOrder.indexOf(playerId)
      if (idxA !== -1 && idxB !== -1) {
        const newOrder = [...benchOrder]
        ;[newOrder[idxA], newOrder[idxB]] = [newOrder[idxB], newOrder[idxA]]
        setBenchOrder(newOrder)
      }
      setSelectedPlayer(null)
      return
    }

    setSelectedPlayer(playerId)
  }

  function toggleCaptain(e, playerId) {
    e.stopPropagation()
    if (isHistorical || isLocked) return
    if (!starters.includes(playerId)) return
    if (captains.includes(playerId)) {
      setCaptains(captains.filter(id => id !== playerId))
    } else if (captains.length < maxCaptains) {
      setCaptains([...captains, playerId])
    }
  }

  async function toggleTripleCaptain() {
    if (!activeGw || isLocked || tcUsedElsewhere) return
    const otherChipThisGw = userChips.find(c => c.gameweek_id === activeGw.id && c.chip_name !== 'triple_captain')
    if (otherChipThisGw) return
    if (tripleCapActive) {
      await supabase.from('user_chips').delete().eq('user_id', user.id).eq('chip_name', 'triple_captain')
      setUserChips(prev => prev.filter(c => c.chip_name !== 'triple_captain'))
    } else {
      const { data } = await supabase.from('user_chips')
        .insert({ user_id: user.id, chip_name: 'triple_captain', gameweek_id: activeGw.id })
        .select().single()
      if (data) setUserChips(prev => [...prev, data])
    }
  }

  async function toggleDoubleCaptain() {
    if (!activeGw || isLocked || dcUsedElsewhere) return
    const otherChipThisGw = userChips.find(c => c.gameweek_id === activeGw.id && c.chip_name !== 'double_captain')
    if (otherChipThisGw) return
    if (dcActive) {
      await supabase.from('user_chips').delete().eq('user_id', user.id).eq('chip_name', 'double_captain')
      setUserChips(prev => prev.filter(c => c.chip_name !== 'double_captain'))
      setCaptains(prev => prev.slice(0, 1))
    } else {
      const { data } = await supabase.from('user_chips')
        .insert({ user_id: user.id, chip_name: 'double_captain', gameweek_id: activeGw.id })
        .select().single()
      if (data) setUserChips(prev => [...prev, data])
    }
  }

  async function toggleBenchBoost() {
    if (!activeGw || isLocked || bbUsedElsewhere) return
    const otherChipThisGw = userChips.find(c => c.gameweek_id === activeGw.id && c.chip_name !== 'bench_boost')
    if (otherChipThisGw) return
    if (bbActive) {
      await supabase.from('user_chips').delete().eq('user_id', user.id).eq('chip_name', 'bench_boost')
      setUserChips(prev => prev.filter(c => c.chip_name !== 'bench_boost'))
    } else {
      const { data } = await supabase.from('user_chips')
        .insert({ user_id: user.id, chip_name: 'bench_boost', gameweek_id: activeGw.id })
        .select().single()
      if (data) setUserChips(prev => [...prev, data])
    }
  }

  // ── Save ───────────────────────────────────────────────────────────────
  function validateSelection() {
    if (squad.length !== 8) return 'Select exactly 8 players for your squad'
    if (starters.length !== 5) return 'Select exactly 5 starters'
    if (captains.length === 0) return 'Select a captain'
    if (dcActive && captains.length < 2) return 'Select 2 captains for Double Captain chip'
    const starterPlayers = players.filter(p => starters.includes(p.id))
    for (const pos of ['DEF', 'MID', 'FWD']) {
      if (starterPlayers.filter(p => p.position === pos).length > 2)
        return `Max 2 ${POSITION_LABELS[pos]}s in starters`
    }
    return null
  }

  async function saveSelection() {
    if (!activeGw) { setError('No active gameweek — cannot save'); return }
    const validationError = validateSelection()
    if (validationError) { setError(validationError); return }
    setError('')
    setSaving(true)

    const { error: deleteError } = await supabase.from('selections')
      .delete()
      .eq('user_id', user.id)
      .eq('gameweek_id', activeGw.id)

    if (deleteError) {
      setError('Could not clear previous selection: ' + deleteError.message)
      setSaving(false)
      return
    }

    const rows = squad.map(playerId => ({
      user_id: user.id,
      gameweek_id: activeGw.id,
      player_id: playerId,
      is_starter: starters.includes(playerId),
      is_captain: captains.includes(playerId),
      bench_order: starters.includes(playerId) ? null : benchOrder.indexOf(playerId) + 1,
    }))

    const { error: insertError } = await supabase.from('selections').insert(rows)
    if (insertError) {
      setError(insertError.message)
    } else {
      setSaved(true)
      setCarriedOver(null)
      await loadSelectionsForGw(activeGw, user.id, allGameweeks, activeGw)
      setTimeout(() => setSaved(false), 3000)
    }
    setSaving(false)
  }

  const benchPlayers = squad.filter(id => !starters.includes(id))
  const displayBench = benchOrder.length > 0 ? benchOrder : benchPlayers

  // ── Auto-sub effective lineup (historical only) ────────────────────────
  function computeEffectiveLineup(starterIds, benchIds) {
    const effective = [...starterIds]
    const subbedIn = new Set()
    const subbedOut = new Set()
    for (let i = 0; i < effective.length; i++) {
      const sid = effective[i]
      if (playerMinutes[sid] !== 0) continue
      const starter = players.find(p => p.id === sid)
      for (const bid of benchIds) {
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
        }
        effective[i] = bid
        subbedIn.add(bid)
        subbedOut.add(sid)
        break
      }
    }
    return { effective, subbedIn, subbedOut }
  }

  // ── Player modal ───────────────────────────────────────────────────────
  function PlayerModal() {
    if (!modalPlayer) return null
    const player = players.find(p => p.id === modalPlayer)
    if (!player) return null
    const form = playerForm[player.id]
    const pct = pickedPct[player.id]
    return (
      <div className="player-modal-backdrop" onClick={() => setModalPlayer(null)}>
        <div className="player-modal" onClick={e => e.stopPropagation()}>
          <button className="modal-close" onClick={() => setModalPlayer(null)}>✕</button>
          <div className="modal-header">
            <span className={`pos-badge ${player.position.toLowerCase()}`}>{POS_NOR[player.position]}</span>
            <div className="modal-player-name">{player.name}</div>
          </div>
          <div className="modal-stats">
            <div className="modal-stat">
              <span className="modal-stat-label">Form</span>
              <span className="modal-stat-value">
                {form != null ? (form % 1 === 0 ? form : form.toFixed(1)) : '—'}
              </span>
            </div>
            <div className="modal-stat">
              <span className="modal-stat-label">% Picked</span>
              <span className="modal-stat-value">
                {pct != null ? `${pct}%` : '—'}
              </span>
            </div>
          </div>
        </div>
      </div>
    )
  }

  // ── Gameweek navigator ─────────────────────────────────────────────────
  const gwIndex = allGameweeks.findIndex(g => g.id === selectedGw?.id)
  const canGoNewer = gwIndex > 0
  const canGoOlder = gwIndex < allGameweeks.length - 1

  function GwNavigator() {
    const under24h = countdown && !countdown.includes('d') && countdown !== 'Deadline passed'
    const deadlineDisplay = !activeGw?.deadline ? null
      : countdown === 'Deadline passed' ? { text: 'Deadline passed', urgent: false }
      : under24h ? { text: `Deadline in ${countdown}`, urgent: true }
      : { text: `Deadline: ${formatDeadline(activeGw.deadline)}`, urgent: false }

    return (
      <div className="gw-navigator-wrap">
        <div className="gw-navigator">
          <button className="gw-nav-btn" onClick={() => handleGwNav(1)} disabled={!canGoOlder}>‹</button>
          <span className="gw-nav-label">{selectedGw?.label || '—'}</span>
          <button className="gw-nav-btn" onClick={() => handleGwNav(-1)} disabled={!canGoNewer}>›</button>
        </div>
        {!isHistorical && deadlineDisplay && (
          <div className={`deadline-countdown${deadlineDisplay.urgent ? ' urgent' : ''}`}>
            {deadlineDisplay.text}
          </div>
        )}
      </div>
    )
  }

  function PointsSection() {
    return (
      <div className="section" style={{ marginTop: '1rem', marginBottom: '0.5rem' }}>
        <button
          className={`section-title collapsible${pointsOpen ? ' is-open' : ''}`}
          onClick={() => setPointsOpen(o => !o)}
        >
          Poengbetingelser
          <span className="collapse-arrow">{pointsOpen ? '▲' : '▼'}</span>
        </button>
        {pointsOpen && (
          <div className="board collapsible-board" style={{ padding: '1rem 1.2rem' }}>
            <div className="legend-grid">
              <span>Dagens Kåffagutt</span><span>+2</span>
              <span>Spilte i kamp</span><span>+1</span>
              <span>60+ minutter</span><span>+1</span>
              <span>Mål (ANG)</span><span>+4</span>
              <span>Mål (MID)</span><span>+5</span>
              <span>Mål (FOR/KEE)</span><span>+6</span>
              <span>Assist</span><span>+3</span>
              <span>Rent bur KEE/FOR (0 mål imot)</span><span>+4</span>
              <span>Mål imot (KEE/FOR)</span><span>-1</span>
              <span>Rent bur (MID)</span><span>+1</span>
              <span>Gult kort</span><span>-1</span>
              <span>Rødt kort</span><span>-2</span>
              <span>Kaptein</span><span>×2</span>
              <span>Triple Captain (chip)</span><span>×3</span>
              <span>Double Captain (chip)</span><span>2× ×2</span>
              <span>Bench Boost (chip)</span><span>Alle spiller</span>
            </div>
          </div>
        )}
      </div>
    )
  }

  function ChipSection() {
    if (isHistorical) return null
    return (
      <div className="chips-section">
        <div className="chips-label">Chips</div>
        <div
          className={`chip-card${tripleCapActive ? ' chip-active' : ''}${tcUsedElsewhere ? ' chip-used' : ''}`}
          onClick={!isLocked && !tcUsedElsewhere ? toggleTripleCaptain : undefined}
          style={{ cursor: isLocked || tcUsedElsewhere ? 'default' : 'pointer' }}
        >
          <div className="chip-info">
            <span className="chip-name">Triple Captain</span>
            <span className="chip-desc">Captain scores ×3 this gameweek</span>
          </div>
          <span className={`chip-badge${tripleCapActive ? ' active' : ''}${tcUsedElsewhere ? ' used' : ''}`}>
            {tcUsedElsewhere ? 'Used' : tripleCapActive ? 'Active' : 'Available'}
          </span>
        </div>
        <div
          className={`chip-card${dcActive ? ' chip-active' : ''}${dcUsedElsewhere ? ' chip-used' : ''}`}
          onClick={!isLocked && !dcUsedElsewhere ? toggleDoubleCaptain : undefined}
          style={{ cursor: isLocked || dcUsedElsewhere ? 'default' : 'pointer' }}
        >
          <div className="chip-info">
            <span className="chip-name">Double Captain</span>
            <span className="chip-desc">Pick 2 captains, both score ×2</span>
          </div>
          <span className={`chip-badge${dcActive ? ' active' : ''}${dcUsedElsewhere ? ' used' : ''}`}>
            {dcUsedElsewhere ? 'Used' : dcActive ? 'Active' : 'Available'}
          </span>
        </div>
        <div
          className={`chip-card${bbActive ? ' chip-active' : ''}${bbUsedElsewhere ? ' chip-used' : ''}`}
          onClick={!isLocked && !bbUsedElsewhere ? toggleBenchBoost : undefined}
          style={{ cursor: isLocked || bbUsedElsewhere ? 'default' : 'pointer' }}
        >
          <div className="chip-info">
            <span className="chip-name">Bench Boost</span>
            <span className="chip-desc">All bench players also score points</span>
          </div>
          <span className={`chip-badge${bbActive ? ' active' : ''}${bbUsedElsewhere ? ' used' : ''}`}>
            {bbUsedElsewhere ? 'Used' : bbActive ? 'Active' : 'Available'}
          </span>
        </div>
      </div>
    )
  }

  // ── TEAM VIEW ──────────────────────────────────────────────────────────
  if (showTeamView || (isHistorical && !noTeam && squad.length > 0)) {
    const selIsStarter = selectedPlayer ? starters.includes(selectedPlayer) : null

    const hasStats = Object.keys(playerMinutes).length > 0
    const { effective: effectiveStarters, subbedIn, subbedOut } =
      (isHistorical && hasStats)
        ? computeEffectiveLineup(starters, displayBench)
        : { effective: starters, subbedIn: new Set(), subbedOut: new Set() }

    return (
      <div className="page team-page">
        <div className="page-header">
          <div>
            <h2 className="page-title">My Team</h2>
            <p className="page-sub">
              {isHistorical
                ? 'Historical team — read only'
                : selectedPlayer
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
            {!isHistorical && !isLocked && (
              <button className="secondary-btn" onClick={() => { setEditMode(true); setSelectedPlayer(null) }}>
                Edit Squad
              </button>
            )}
          </div>
        </div>

        <GwNavigator />

        {isLocked && (
          <div className="deadline-passed-banner">
            Deadline has passed — team is locked
          </div>
        )}

        {carriedOver && (
          <div className="carryover-banner">
            Team carried over from {carriedOver} — save to confirm your selection
          </div>
        )}

        {isHistorical && chipUsedInSelectedGw && (
          <div className="chip-used-banner">
            {chipUsedInSelectedGw.chip_name === 'triple_captain' ? 'Triple Captain'
              : chipUsedInSelectedGw.chip_name === 'double_captain' ? 'Double Captain'
              : chipUsedInSelectedGw.chip_name === 'bench_boost' ? 'Bench Boost'
              : chipUsedInSelectedGw.chip_name} used this gameweek
          </div>
        )}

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
                    const isSelected = selectedPlayer === player.id
                    const isSwapTarget = !isHistorical && selectedPlayer && !selIsStarter && selectedPlayer !== player.id
                    const wasSubbedIn = subbedIn.has(player.id)
                    return (
                      <div
                        key={player.id}
                        className={`pitch-player pos-${pos.toLowerCase()}${isSelected ? ' selected' : ''}${captains.includes(player.id) ? ' is-captain' : ''}${isSwapTarget ? ' swap-target' : ''}`}
                        onClick={() => handlePitchClick(player.id)}
                      >
                        {captains.includes(player.id) && <span className="captain-badge">C</span>}
                        {wasSubbedIn && <span className="sub-in-badge">↑</span>}
                        <div className="pitch-player-shirt">{POS_NOR[player.position]}</div>
                        <div className="pitch-player-name">{shortName(player.name)}</div>
                        {isHistorical && playerPoints[player.id] !== undefined && (
                          <div className="pitch-player-pts">
                            {captains.includes(player.id) ? playerPoints[player.id] * captainMultiplier : playerPoints[player.id]} pts
                          </div>
                        )}
                        {!isHistorical && (
                          <button
                            className={`captain-toggle${captains.includes(player.id) ? ' active' : ''}`}
                            onClick={e => toggleCaptain(e, player.id)}
                          >C</button>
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
              {displayBench.map((id, idx) => {
                const player = players.find(p => p.id === id)
                const isSelected = selectedPlayer === id
                const isSwapTarget = !isHistorical && selectedPlayer && selectedPlayer !== id
                const wasSubbedIn = subbedIn.has(id)
                return (
                  <div
                    key={id}
                    className={`pitch-player bench pos-${player?.position.toLowerCase()}${isSelected ? ' selected' : ''}${isSwapTarget ? ' swap-target' : ''}${wasSubbedIn ? ' subbed-in' : ''}`}
                    onClick={() => handlePitchClick(id)}
                  >
                    <span className="bench-priority">{idx + 1}</span>
                    {wasSubbedIn && <span className="sub-in-badge">↑</span>}
                    <div className="pitch-player-shirt">{POS_NOR[player?.position]}</div>
                    <div className="pitch-player-name">{shortName(player?.name)}</div>
                    {isHistorical && playerPoints[id] !== undefined && (
                      <div className="pitch-player-pts">{playerPoints[id]} pts</div>
                    )}
                  </div>
                )
              })}
              {isHistorical && [...subbedOut].map(id => {
                const player = players.find(p => p.id === id)
                return (
                  <div key={id} className={`pitch-player bench pos-${player?.position.toLowerCase()} subbed-out`}>
                    <span className="sub-out-badge">↓</span>
                    <div className="pitch-player-shirt">{POS_NOR[player?.position]}</div>
                    <div className="pitch-player-name">{shortName(player?.name)}</div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>

        {error && <div ref={errorRef} className="form-error save-error">{error}</div>}
        {!isHistorical && !isLocked && (
          <button
            className={`save-btn${saved ? ' saved' : ''}`}
            onClick={saveSelection}
            disabled={saving}
          >
            {saving ? 'Saving...' : saved ? '✓ Saved!' : 'Save Team'}
          </button>
        )}
        <ChipSection />
        <PointsSection />
        <PlayerModal />
      </div>
    )
  }

  // ── HISTORICAL — NO TEAM ───────────────────────────────────────────────
  if (isHistorical && noTeam) {
    return (
      <div className="page team-page">
        <div className="page-header">
          <div>
            <h2 className="page-title">My Team</h2>
            <p className="page-sub">Historical team</p>
          </div>
        </div>
        <GwNavigator />
        <div className="empty-state" style={{ marginTop: '2rem' }}>
          No team saved for this gameweek
        </div>
      </div>
    )
  }

  // ── PICK VIEW ──────────────────────────────────────────────────────────
  return (
    <div className="page team-page">
      <div className="page-header">
        <div>
          <h2 className="page-title">{activeGw?.label || 'No Active Gameweek'}</h2>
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

      <GwNavigator />

      {carriedOver && (
        <div className="carryover-banner">
          Team carried over from {carriedOver} — save to confirm your selection
        </div>
      )}

      <div className="selection-status">
        <div className={`status-pill ${squad.length === 8 ? 'done' : ''}`}>Squad: {squad.length}/8</div>
        <div className={`status-pill ${starters.length === 5 ? 'done' : ''}`}>Starters: {starters.length}/5</div>
        <div className={`status-pill ${captains.length >= 1 ? 'done' : ''}`}>
          {dcActive
            ? `Captains: ${captains.map(id => players.find(p => p.id === id)?.name?.split(' ')[0] ?? '?').join(' + ') || 'None'} (${captains.length}/2)`
            : `Captain: ${captains.length ? players.find(p => p.id === captains[0])?.name?.split(' ')[0] : 'None'}`}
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
                const isCaptain = captains.includes(player.id)
                return (
                  <div
                    key={player.id}
                    className={`player-card${inSquad ? ' in-squad' : ''}${isStarter ? ' is-starter' : ''}${isCaptain ? ' is-captain' : ''}`}
                  >
                    <div className="player-name-row">
                      <div className="player-name">{player.name}</div>
                      <button className="info-btn" onClick={() => setModalPlayer(player.id)}>i</button>
                    </div>
                    {playerForm[player.id] != null && (
                      <div className="player-form">
                        Form: {playerForm[player.id] % 1 === 0
                          ? playerForm[player.id]
                          : playerForm[player.id].toFixed(1)}
                      </div>
                    )}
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
                          {isStarter ? '▶ Starting' : `▷ Bench ${benchOrder.indexOf(player.id) + 1}`}
                        </button>
                      )}
                      {isStarter && (
                        <button
                          className={`action-btn captain-btn${isCaptain ? ' active' : ''}`}
                          onClick={() => {
                            if (isCaptain) setCaptains(captains.filter(id => id !== player.id))
                            else if (captains.length < maxCaptains) setCaptains([...captains, player.id])
                          }}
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
      <ChipSection />
      <PointsSection />
      <PlayerModal />
    </div>
  )
}
