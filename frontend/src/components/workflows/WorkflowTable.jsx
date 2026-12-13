import { Link } from 'react-router-dom'
import WorkflowStatusBadge from './WorkflowStatusBadge.jsx'

function WorkflowTable({ filteredWorkflows, onToggleStatus, totalWorkflows }) {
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
        <span className="workflow-sample-label">Sample data</span>
      </div>

      <div className="workflow-list-note">
        Workflow details are not available yet. “Edit (placeholder)” opens the
        new-workflow placeholder, not an existing workflow editor.
      </div>

      <div className="workflow-list-table-scroll">
        <table className="workflow-list-table">
          <thead>
            <tr>
              <th scope="col">Workflow Name</th>
              <th scope="col">Trigger</th>
              <th scope="col">Last Run</th>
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
                      {workflow.triggerLabel}
                    </span>
                    <span className="workflow-trigger-description">
                      {workflow.triggerDescription}
                    </span>
                  </td>
                  <td className="workflow-list-muted">{workflow.lastRun}</td>
                  <td>
                    <WorkflowStatusBadge status={workflow.status} />
                  </td>
                  <td>
                    <time
                      className="workflow-list-muted"
                      dateTime={workflow.createdAtDateTime}
                    >
                      {workflow.createdAt}
                    </time>
                  </td>
                  <td>
                    <div className="workflow-row-actions">
                      <button
                        aria-label={`View details for ${workflow.name}; not available yet`}
                        className="workflow-row-action workflow-view-disabled"
                        disabled
                        title="Workflow detail pages are not implemented yet."
                        type="button"
                      >
                        View
                      </button>
                      <Link
                        aria-label={`Edit placeholder for ${workflow.name}`}
                        className="workflow-row-action workflow-edit-placeholder"
                        title="Opens the new-workflow placeholder; it does not edit this workflow."
                        to="/workflows/new"
                      >
                        Edit (placeholder)
                      </Link>
                      <button
                        aria-label={`${workflow.status === 'active' ? 'Pause' : 'Activate'} ${workflow.name}`}
                        className={`workflow-row-action workflow-toggle-${workflow.status === 'active' ? 'pause' : 'activate'}`}
                        onClick={() => onToggleStatus(workflow.id)}
                        type="button"
                      >
                        {workflow.status === 'active' ? 'Pause' : 'Activate'}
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
