import QuickActions from '../components/dashboard/QuickActions.jsx'
import RecentActivity from '../components/dashboard/RecentActivity.jsx'
import RecentWorkflows from '../components/dashboard/RecentWorkflows.jsx'
import StatsCards from '../components/dashboard/StatsCards.jsx'
import WelcomeSection from '../components/dashboard/WelcomeSection.jsx'
import './dashboard.css'

function Dashboard() {
  return (
    <div className="dashboard-page">
      <WelcomeSection />
      <StatsCards />
      <RecentWorkflows />
      <div className="dashboard-lower-grid">
        <RecentActivity />
        <QuickActions />
      </div>
    </div>
  )
}

export default Dashboard
