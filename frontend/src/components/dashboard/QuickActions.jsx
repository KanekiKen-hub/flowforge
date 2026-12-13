import { Link } from 'react-router-dom'
import { quickActions } from '../../data/dashboardData.js'
import DashboardIcon from './DashboardIcon.jsx'

function QuickActions() {
  return (
    <section className="dashboard-panel quick-actions-panel" aria-labelledby="quick-actions-heading">
      <div className="dashboard-panel-header">
        <div>
          <h2 id="quick-actions-heading">Quick Actions</h2>
          <p>Jump back into your workspace</p>
        </div>
      </div>
      <div className="quick-actions-list">
        {quickActions.map((action) => (
          <Link className="quick-action-link" key={action.to} to={action.to}>
            <span className="quick-action-icon">
              <DashboardIcon name={action.icon} size={18} />
            </span>
            <span className="quick-action-copy">
              <strong>{action.label}</strong>
              <span>{action.description}</span>
            </span>
            <DashboardIcon className="quick-action-arrow" name="arrow" size={15} />
          </Link>
        ))}
      </div>
    </section>
  )
}

export default QuickActions
