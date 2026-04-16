import { useEffect, useState } from 'react'
import { AuthProvider, useAuth } from './components/AuthContext'
import LoginPage from './pages/LoginPage'
import TeamSelection from './pages/TeamSelection'
import Leaderboard from './pages/Leaderboard'
import AdminStats from './pages/AdminStats'
import Nav from './components/Nav'

function AppInner() {
  const { user, profile, loading } = useAuth()
  const [page, setPage] = useState('team')

  if (loading) return (
    <div className="loading-screen">
      <div className="loading-badge">AMIGOS FANTASY</div>
    </div>
  )

  if (!user) return <LoginPage />

  return (
    <div className="app">
      <Nav page={page} setPage={setPage} profile={profile} />
      <main className="main-content">
        {page === 'team' && <TeamSelection />}
        {page === 'leaderboard' && <Leaderboard />}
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
