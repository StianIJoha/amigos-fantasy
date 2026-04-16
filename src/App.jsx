import { useEffect, useState } from 'react'
import { AuthProvider, useAuth } from './components/AuthContext'
import LoginPage from './pages/LoginPage'
import TeamSelection from './pages/TeamSelection'
import Leaderboard from './pages/Leaderboard'
import AdminStats from './pages/AdminStats'
import PlayerStats from './pages/PlayerStats'
import ViewTeam from './pages/ViewTeam'
import Nav from './components/Nav'

function AppInner() {
  const { user, profile, loading } = useAuth()
  const [page, setPage] = useState('team')
  const [viewingUser, setViewingUser] = useState(null) // { id, name }

  function handleViewTeam(userId, displayName) {
    setViewingUser({ id: userId, name: displayName })
  }

  function handleBack() {
    setViewingUser(null)
  }

  function handleSetPage(newPage) {
    setViewingUser(null)
    setPage(newPage)
  }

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
      <Nav page={page} setPage={handleSetPage} profile={profile} />
      <main className="main-content">
        {viewingUser ? (
          <ViewTeam userId={viewingUser.id} displayName={viewingUser.name} onBack={handleBack} />
        ) : (
          <>
            {page === 'team' && <TeamSelection />}
            {page === 'leaderboard' && <Leaderboard onViewTeam={handleViewTeam} />}
            {page === 'stats' && <PlayerStats />}
            {page === 'admin' && profile?.is_admin && <AdminStats />}
          </>
        )}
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
