import { Link } from 'react-router-dom'
import WorkflowIcon from './WorkflowIcon.jsx'

function WorkflowHeader({ onRefresh, refreshing = false }) {
  return (
    <header className="workflows-header">
      <div>
        <h2>Workflows</h2>
        <p>Create, manage, and monitor your automations.</p>
      </div>
      <div className="workflows-header-actions">
        <button
          className="workflows-editor-link"
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
        >
          {refreshing ? 'Refreshing…' : 'Refresh'}
        </button>
        <Link className="workflows-create-button" to="/workflows/new">
          <WorkflowIcon name="plus" size={17} />
          <span>Create Workflow</span>
        </Link>
      </div>
    </header>
  )
}

export default WorkflowHeader
