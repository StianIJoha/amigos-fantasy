import { useEffect, useState } from 'react'
import { AuthProvider, useAuth } from './components/AuthContext'
import LoginPage from './pages/LoginPage'
import TeamSelection from './pages/TeamSelection'
import Leaderboard from './pages/Leaderboard'
import AdminStats from './pages/AdminStats'
import PlayerStats from './pages/PlayerStats'
import Nav from './components/Nav'

function AppInner() {
  const { user, profile, loading } = useAuth()
  const [page, setPage] = useState('team')

  if (loading) return (
    <div className="loading-screen">
      <div className="loading-content">
        <img src="/KFUM-Amigos-Logo-removebg-preview.png" alt="KFUM Amigos" className="loading-logo" />
        <div className="loading-badge">AMIGOS FANTASY</div>
      </div>
    </div>
  )

  if (!user) return <LoginPage />

  return (
    <div className="app">
      <Nav page={page} setPage={setPage} profile={profile} />
      <main className="main-content">
        {page === 'team' && <TeamSelection />}
        {page === 'leaderboard' && <Leaderboard />}
        {page === 'stats' && <PlayerStats />}
        {page === 'admin' && profile?.is_admin && <AdminStats />}
      </main>
    </div>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <AppInner />
    </AuthProvider>
  )
}
