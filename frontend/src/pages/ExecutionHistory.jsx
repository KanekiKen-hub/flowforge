import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { apiRequest } from '../api/client.js'
import ExecutionStatusBadge from '../components/executions/ExecutionStatusBadge.jsx'
import './executions.css'

function formatDate(value) {
  return value ? new Date(value).toLocaleString() : 'Unknown'
}

function formatDuration(startedAt, completedAt) {
  if (!startedAt || !completedAt) return '—'
  const duration = new Date(completedAt).getTime() - new Date(startedAt).getTime()
  if (!Number.isFinite(duration) || duration < 0) return '—'
  if (duration < 1000) return `${duration} ms`
  if (duration < 60000) return `${(duration / 1000).toFixed(1)} s`
  return `${(duration / 60000).toFixed(1)} min`
}

function ExecutionHistory() {
  const [executions, setExecutions] = useState([])
  const [pagination, setPagination] = useState(null)
  const [page, setPage] = useState(1)
  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  async function loadExecutions() {
    setLoading(true)
    setError('')
    try {
      const payload = await apiRequest(
        `/executions?page=${page}&limit=20`,
      )
      setExecutions(payload.data.items)
      setPagination(payload.data.pagination)
    } catch (requestError) {
      setError(requestError.message || 'Unable to load execution history.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    async function load() {
      try {
        const payload = await apiRequest(
          `/executions?page=${page}&limit=20`,
        )
        if (active) {
          setExecutions(payload.data.items)
          setPagination(payload.data.pagination)
        }
      } catch (requestError) {
        if (active) {
          setError(requestError.message || 'Unable to load execution history.')
        }
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    return () => {
      active = false
    }
  }, [page])

  const filteredExecutions = executions.filter((execution) => {
    const workflowName = execution.workflow?.name || ''
    const matchesSearch =
      workflowName.toLowerCase().includes(searchTerm.trim().toLowerCase()) ||
      execution.id.toLowerCase().includes(searchTerm.trim().toLowerCase())
    const matchesStatus =
      statusFilter === 'all' ||
      String(execution.status).toUpperCase() === statusFilter
    return matchesSearch && matchesStatus
  })

  return (
    <main className="execution-history-page">
      <header className="execution-history-header">
        <div>
          <span className="execution-history-kicker">Monitoring</span>
          <h1>Execution history</h1>
          <p>Review workflow runs and their results.</p>
        </div>
        <button
          className="execution-refresh"
          type="button"
          onClick={loadExecutions}
          disabled={loading}
        >
          {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </header>

      <section className="execution-history-toolbar" aria-label="Execution filters">
        <label>
          <span className="execution-sr-only">Search executions</span>
          <input
            type="search"
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            placeholder="Search workflow or execution ID"
          />
        </label>
        <label>
          <span className="execution-sr-only">Filter by status</span>
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
          >
            <option value="all">All statuses</option>
            <option value="PENDING">Pending</option>
            <option value="RUNNING">Running</option>
            <option value="SUCCESS">Succeeded</option>
            <option value="FAILED">Failed</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
        </label>
      </section>

      {loading ? (
        <section className="execution-history-state" role="status">
          Loading executions…
        </section>
      ) : error ? (
        <section className="execution-history-state execution-history-error" role="alert">
          <strong>Unable to load execution history</strong>
          <p>{error}</p>
          <button type="button" onClick={loadExecutions}>Try again</button>
        </section>
      ) : filteredExecutions.length === 0 ? (
        <section className="execution-history-state">
          <strong>
            {executions.length === 0 ? 'No executions yet' : 'No matching executions'}
          </strong>
          <p>
            {executions.length === 0
              ? 'Run an active workflow to see its execution history.'
              : 'Try changing your search or status filter.'}
          </p>
        </section>
      ) : (
        <section className="execution-history-table-wrap" aria-label="Execution history">
          <table className="execution-history-table">
            <thead>
              <tr>
                <th>Workflow</th>
                <th>Execution ID</th>
                <th>Status</th>
                <th>Started</th>
                <th>Duration</th>
                <th aria-label="Open execution" />
              </tr>
            </thead>
            <tbody>
              {filteredExecutions.map((execution) => (
                <tr key={execution.id}>
                  <td>
                    <strong>{execution.workflow?.name || 'Unknown workflow'}</strong>
                  </td>
                  <td>
                    <code title={execution.id}>{execution.id.slice(0, 8)}…</code>
                  </td>
                  <td>
                    <ExecutionStatusBadge status={execution.status} />
                  </td>
                  <td>{formatDate(execution.startedAt || execution.createdAt)}</td>
                  <td>{formatDuration(execution.startedAt, execution.completedAt)}</td>
                  <td>
                    <Link
                      className="execution-open-link"
                      to={`/executions/${encodeURIComponent(execution.id)}`}
                    >
                      View
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {pagination && pagination.totalPages > 1 && (
        <nav className="execution-pagination" aria-label="Execution history pages">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((current) => current - 1)}
          >
            Previous
          </button>
          <span>Page {pagination.page} of {pagination.totalPages}</span>
          <button
            type="button"
            disabled={page >= pagination.totalPages}
            onClick={() => setPage((current) => current + 1)}
          >
            Next
          </button>
        </nav>
      )}
    </main>
  )
}

export default ExecutionHistory
