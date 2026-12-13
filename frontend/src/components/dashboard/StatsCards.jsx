import { dashboardStats } from '../../data/dashboardData.js'
import DashboardIcon from './DashboardIcon.jsx'

function StatsCards() {
  return (
    <section aria-labelledby="overview-heading">
      <div className="dashboard-section-heading overview-heading">
        <h2 id="overview-heading">Overview</h2>
        <span className="sample-data-badge">Sample data</span>
      </div>
      <div className="dashboard-stats-grid">
        {dashboardStats.map((stat) => (
          <article className="dashboard-stat-card" key={stat.label}>
            <div className={`stat-icon stat-icon-${stat.tone}`}>
              <DashboardIcon name={stat.icon} size={20} />
            </div>
            <span className="stat-label">{stat.label}</span>
            <strong className="stat-value">{stat.value}</strong>
            <span className="stat-supporting">{stat.supportingText}</span>
          </article>
        ))}
      </div>
    </section>
  )
}

export default StatsCards
