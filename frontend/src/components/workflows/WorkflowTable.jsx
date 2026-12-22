import { Link } from 'react-router-dom'
import WorkflowStatusBadge from './WorkflowStatusBadge.jsx'

function WorkflowTable({
  filteredWorkflows,
  onDelete,
  onToggleStatus,
  totalWorkflows,
  busyWorkflowId,
  loading,
}) {
  const hasNoWorkflows = totalWorkflows === 0

  return (
    <section aria-label="Workflow list" className="workflow-list-panel">
      <div className="workflow-list-heading">
        <div>
          <h2>Your Workflows</h2>
          <p>
            Showing {filteredWorkflows.length} of {totalWorkflows} workflows
          </p>
        </div>
        {loading && <span className="workflow-sample-label">Loading</span>}
      </div>

      <div className="workflow-list-table-scroll">
        <table className="workflow-list-table">
          <thead>
            <tr>
              <th scope="col">Workflow Name</th>
              <th scope="col">Trigger</th>
              <th scope="col">Updated</th>
              <th scope="col">Status</th>
              <th scope="col">Created At</th>
              <th scope="col">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredWorkflows.length > 0 ? (
              filteredWorkflows.map((workflow) => (
                <tr key={workflow.id}>
                  <td className="workflow-list-name-cell">
                    <strong>{workflow.name}</strong>
                    <span>{workflow.description}</span>
                  </td>
                  <td>
                    <span className="workflow-trigger-type">
                      {workflow.triggerType}
                    </span>
                    <span className="workflow-trigger-description">
                      {workflow.description || 'No description'}
                    </span>
                  </td>
                  <td className="workflow-list-muted">
                    {workflow.updatedAt
                      ? new Date(workflow.updatedAt).toLocaleDateString()
                      : 'Unknown'}
                  </td>
                  <td>
                    <WorkflowStatusBadge status={workflow.status} />
                  </td>
                  <td>
                    <time className="workflow-list-muted" dateTime={workflow.createdAt}>
                      {workflow.createdAt ? new Date(workflow.createdAt).toLocaleDateString() : 'Unknown'}
                    </time>
                  </td>
                  <td>
                    <div className="workflow-row-actions">
                      <Link
                        aria-label={`Edit ${workflow.name}`}
                        className="workflow-row-action workflow-edit-placeholder"
                        to={`/workflows/${encodeURIComponent(workflow.id)}/editor`}
                      >
                        Edit
                      </Link>
                      <button
                        aria-label={`${workflow.status === 'active' ? 'Pause' : 'Activate'} ${workflow.name}`}
                        className={`workflow-row-action workflow-toggle-${workflow.status === 'active' ? 'pause' : 'activate'}`}
                        onClick={() => onToggleStatus(workflow.id)}
                        type="button"
                        disabled={busyWorkflowId === workflow.id}
                      >
                        {workflow.status === 'active' ? 'Pause' : 'Activate'}
                      </button>
                      <button
                        aria-label={`Delete ${workflow.name}`}
                        className="workflow-row-action"
                        type="button"
                        disabled={busyWorkflowId === workflow.id}
                        onClick={() => {
                          if (window.confirm(`Delete "${workflow.name}"?`)) {
                            onDelete(workflow.id)
                          }
                        }}
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td className="workflow-empty-cell" colSpan="6">
                  {hasNoWorkflows ? (
                    <div className="workflow-empty-state">
                      <strong>No workflows created yet</strong>
                      <p>Create your first workflow to start automating tasks.</p>
                      <Link to="/workflows/new">Create your first workflow</Link>
                    </div>
                  ) : (
                    <div className="workflow-empty-state">
                      <strong>No workflows match your search or filters</strong>
                      <p>Try a different name, status, or trigger type.</p>
                    </div>
                  )}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}

export default WorkflowTable
