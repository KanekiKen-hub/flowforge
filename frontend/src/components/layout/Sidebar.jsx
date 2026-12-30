import { NavLink } from 'react-router-dom'

const navigation = [
  { label: 'Dashboard', to: '/dashboard', marker: 'D' },
  { label: 'Workflows', to: '/workflows', marker: 'W' },
  { label: 'Create workflow', to: '/workflows/new', marker: '+' },
  { label: 'Execution history', to: '/executions', marker: 'E' },
  { label: 'Credentials', to: '/credentials', marker: 'C' },
  { label: 'Settings', to: '/settings', marker: 'S' },
]

function Sidebar() {
  return (
    <aside className="sidebar">
      <NavLink className="brand" to="/dashboard" aria-label="FlowForge home">
        <span className="brand-mark" aria-hidden="true">
          <span />
          <span />
          <span />
        </span>
        <span>FlowForge</span>
      </NavLink>

      <nav className="sidebar-nav" aria-label="Main navigation">
        <span className="nav-section-label">Workspace</span>
        {navigation.map(({ label, to, marker }) => (
          <NavLink
            className={({ isActive }) =>
              `nav-link${isActive ? ' nav-link-active' : ''}`
            }
            key={to}
            to={to}
            end={to === '/workflows'}
          >
            <span className="nav-marker" aria-hidden="true">
              {marker}
            </span>
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="sidebar-footer">
        <span className="status-indicator" />
        <span>Workspace ready</span>
      </div>
    </aside>
  )
}

export default Sidebar
