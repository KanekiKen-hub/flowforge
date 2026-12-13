import { recentActivity } from '../../data/dashboardData.js'
import DashboardIcon from './DashboardIcon.jsx'

const activityIcons = {
  success: 'check',
  failed: 'alert',
  running: 'running',
}

const activityLabels = {
  success: 'Succeeded',
  failed: 'Failed',
  running: 'Running',
}

function RecentActivity() {
  return (
    <section className="dashboard-panel" aria-labelledby="recent-activity-heading">
      <div className="dashboard-panel-header">
        <div>
          <h2 id="recent-activity-heading">Recent Activity</h2>
          <p>Latest execution updates</p>
        </div>
      </div>
      <ol className="activity-list">
        {recentActivity.map((activity) => (
          <li className="activity-item" key={activity.id}>
            <span className={`activity-icon activity-icon-${activity.status}`}>
              <DashboardIcon name={activityIcons[activity.status]} size={15} />
            </span>
            <div className="activity-details">
              <div className="activity-topline">
                <strong>{activity.workflowName}</strong>
                <span className={`run-status run-status-${activity.status}`}>
                  {activityLabels[activity.status]}
                </span>
              </div>
              <p>{activity.description}</p>
              <time dateTime={activity.dateTime}>{activity.timestamp}</time>
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}

export default RecentActivity
