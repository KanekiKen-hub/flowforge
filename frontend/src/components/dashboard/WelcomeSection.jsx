import { Link } from 'react-router-dom'
import DashboardIcon from './DashboardIcon.jsx'

function WelcomeSection() {
  return (
    <section className="dashboard-welcome">
      <div>
        <span className="dashboard-eyebrow">YOUR AUTOMATION OVERVIEW</span>
        <h2>Good morning, Kenneth</h2>
        <p>Here's what's happening with your workflows.</p>
      </div>
      <Link className="dashboard-primary-action" to="/workflows/new">
        <DashboardIcon name="plus" size={18} />
        <span>Create Workflow</span>
      </Link>
    </section>
  )
}

export default WelcomeSection
