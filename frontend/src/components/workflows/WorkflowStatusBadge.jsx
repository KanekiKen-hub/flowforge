const statusLabels = {
  active: 'Active',
  paused: 'Paused',
  failed: 'Failed',
  draft: 'Draft',
  archived: 'Archived',
}

function WorkflowStatusBadge({ status }) {
  return (
    <span className={`workflow-list-status workflow-list-status-${status}`}>
      <span className="workflow-list-status-dot" />
      {statusLabels[status]}
    </span>
  )
}

export default WorkflowStatusBadge
