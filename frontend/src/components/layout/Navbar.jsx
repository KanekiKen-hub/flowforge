import { useLocation } from 'react-router-dom'

const pageTitles = {
  '/dashboard': 'Dashboard',
  '/workflows': 'Workflows',
  '/workflows/new': 'Create workflow',
  '/executions': 'Execution history',
  '/settings': 'Settings',
}

function Navbar() {
  const { pathname } = useLocation()

  return (
    <header className="topbar">
      <div className="topbar-title">
        <span className="topbar-eyebrow">Workspace</span>
        <h1>{pageTitles[pathname] || 'FlowForge'}</h1>
      </div>
      <div className="topbar-actions">
        <div className="user-profile">
          <span className="user-avatar" aria-hidden="true">
            U
          </span>
          <span className="user-name">Your account</span>
        </div>
        <button className="logout-button" type="button">
          Log out
        </button>
      </div>
    </header>
  )
}

export default Navbar
