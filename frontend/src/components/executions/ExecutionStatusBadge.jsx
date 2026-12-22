const labels = {
  PENDING: 'Pending',
  RUNNING: 'Running',
  SUCCESS: 'Succeeded',
  FAILED: 'Failed',
  CANCELLED: 'Cancelled',
}

function ExecutionStatusBadge({ status }) {
  const normalized = String(status || 'PENDING').toUpperCase()
  return (
    <span className={`execution-status execution-status-${normalized.toLowerCase()}`}>
      <span className="execution-status-dot" aria-hidden="true" />
      {labels[normalized] || normalized}
    </span>
  )
}

export default ExecutionStatusBadge
