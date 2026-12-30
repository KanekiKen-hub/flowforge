import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../auth/useAuth.js'

const pageTitles = {
  '/dashboard': 'Dashboard',
  '/workflows': 'Workflows',
  '/workflows/new': 'Create workflow',
  '/executions': 'Execution history',
  '/credentials': 'Credentials',
  '/settings': 'Settings',
}

function Navbar() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const pageTitle =
    pathname.endsWith('/editor')
      ? 'Workflow editor'
      : pageTitles[pathname] || 'FlowForge'

  return (
    <header className="topbar">
      <div className="topbar-title">
        <span className="topbar-eyebrow">Workspace</span>
        <h1>{pageTitle}</h1>
      </div>
      <div className="topbar-actions">
        <div className="user-profile">
          <span className="user-avatar" aria-hidden="true">
            {user?.name?.trim().charAt(0).toUpperCase() || 'U'}
          </span>
          <span className="user-name">{user?.name || 'Your account'}</span>
        </div>
        <button
          className="logout-button"
          type="button"
          onClick={() => {
            logout()
            navigate('/login', { replace: true })
          }}
        >
          Log out
        </button>
      </div>
    </header>
  )
}

export default Navbar
