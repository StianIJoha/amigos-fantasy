import { useAuth } from './AuthContext'

export default function Nav({ page, setPage, profile }) {
  const { signOut } = useAuth()

  return (
    <nav className="nav">
      <div className="nav-logo">
        <img src="/KFUM-Amigos-Logo-removebg-preview.png" alt="KFUM" className="nav-logo-img" />
        <span className="nav-logo-text">AMIGOS</span>
        <span className="nav-logo-sub">FANTASY</span>
      </div>
      <div className="nav-links">
        <button
          className={`nav-btn ${page === 'team' ? 'active' : ''}`}
          onClick={() => setPage('team')}
        >
          My Team
        </button>
        <button
          className={`nav-btn ${page === 'leaderboard' ? 'active' : ''}`}
          onClick={() => setPage('leaderboard')}
        >
          Leaderboard
        </button>
        <button
          className={`nav-btn ${page === 'stats' ? 'active' : ''}`}
          onClick={() => setPage('stats')}
        >
          Statistics
        </button>
        {profile?.is_admin && (
          <button
            className={`nav-btn admin-btn ${page === 'admin' ? 'active' : ''}`}
            onClick={() => setPage('admin')}
          >
            Admin
          </button>
        )}
      </div>
      <div className="nav-user">
        <span className="nav-username">{profile?.display_name}</span>
        <button className="nav-signout" onClick={signOut}>Sign out</button>
      </div>
    </nav>
  )
}
