import { Link } from 'react-router-dom'
import WorkflowIcon from './WorkflowIcon.jsx'

function WorkflowHeader() {
  return (
    <header className="workflows-header">
      <div>
        <h2>Workflows</h2>
        <p>Create, manage, and monitor your automations.</p>
      </div>
      <Link className="workflows-create-button" to="/workflows/new">
        <WorkflowIcon name="plus" size={17} />
        <span>Create Workflow</span>
      </Link>
    </header>
  )
}

export default WorkflowHeader
