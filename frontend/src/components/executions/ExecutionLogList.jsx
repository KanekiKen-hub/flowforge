function ExecutionLogList({ logs }) {
  if (!Array.isArray(logs) || logs.length === 0) {
    return (
      <div className="execution-empty-logs">
        No execution logs are available.
      </div>
    )
  }

  return (
    <ol className="execution-log-list" aria-label="Execution logs">
      {logs.map((log, index) => {
        const level = String(log.level || 'INFO').toUpperCase()
        return (
          <li
            className={`execution-log execution-log-${level.toLowerCase()}`}
            key={log.id || `${log.createdAt}-${index}`}
          >
            <time dateTime={log.createdAt}>
              {log.createdAt ? new Date(log.createdAt).toLocaleString() : 'Unknown time'}
            </time>
            <span className="execution-log-level">{level}</span>
            <div className="execution-log-body">
              <p>{log.message}</p>
              {log.nodeId && (
                <span className="execution-log-node">Node: {log.nodeId}</span>
              )}
            </div>
          </li>
        )
      })}
    </ol>
  )
}

export default ExecutionLogList
