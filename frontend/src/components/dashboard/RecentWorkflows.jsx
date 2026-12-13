import { Link } from 'react-router-dom'
import { recentWorkflows } from '../../data/dashboardData.js'
import DashboardIcon from './DashboardIcon.jsx'

const statusLabels = {
  active: 'Active',
  paused: 'Paused',
  failed: 'Failed',
}

function RecentWorkflows() {
  return (
    <section className="dashboard-panel" aria-labelledby="recent-workflows-heading">
      <div className="dashboard-panel-header">
        <div>
          <h2 id="recent-workflows-heading">Recent Workflows</h2>
          <p>Your latest automations at a glance</p>
        </div>
        <Link className="dashboard-view-all" to="/workflows">
          View all
          <DashboardIcon name="arrow" size={15} />
        </Link>
      </div>

      <div className="workflow-table-scroll">
        <table className="workflow-table">
          <thead>
            <tr>
              <th scope="col">Workflow Name</th>
              <th scope="col">Trigger</th>
              <th scope="col">Last Run</th>
              <th scope="col">Status</th>
              <th scope="col">Actions</th>
            </tr>
          </thead>
          <tbody>
            {recentWorkflows.map((workflow) => (
              <tr key={workflow.id}>
                <td>
                  <span className="workflow-name">{workflow.name}</span>
                </td>
                <td className="workflow-trigger">{workflow.trigger}</td>
                <td className="workflow-last-run">{workflow.lastRun}</td>
                <td>
                  <span className={`workflow-status status-${workflow.status}`}>
                    <span />
                    {statusLabels[workflow.status]}
                  </span>
                </td>
                <td>
                  <Link
                    aria-label={`View execution history for ${workflow.name}`}
                    className="workflow-action-link"
                    to="/executions"
                  >
                    <DashboardIcon name="arrow" size={16} />
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

export default RecentWorkflows
