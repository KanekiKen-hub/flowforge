import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { apiRequest } from '../api/client.js'
import ExecutionStatusBadge from '../components/executions/ExecutionStatusBadge.jsx'
import ExecutionLogList from '../components/executions/ExecutionLogList.jsx'
import JsonViewer from '../components/executions/JsonViewer.jsx'
import './executions.css'

function formatDate(value) {
  return value ? new Date(value).toLocaleString() : 'Not completed'
}

function formatDuration(startedAt, completedAt) {
  if (!startedAt || !completedAt) return 'Not available'
  const duration = new Date(completedAt).getTime() - new Date(startedAt).getTime()
  if (!Number.isFinite(duration) || duration < 0) return 'Not available'
  if (duration < 1000) return `${duration} ms`
  if (duration < 60000) return `${(duration / 1000).toFixed(1)} s`
  return `${(duration / 60000).toFixed(1)} min`
}

function ExecutionDetail() {
  const { executionId } = useParams()
  const [execution, setExecution] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    async function loadExecution() {
      setLoading(true)
      setError('')
      try {
        const payload = await apiRequest(
          `/executions/${encodeURIComponent(executionId)}`,
        )
        if (active) setExecution(payload.data.execution)
      } catch (requestError) {
        if (active) {
          setError(
            requestError.status === 404
              ? 'Execution not found or not accessible.'
              : requestError.message || 'Unable to load this execution.',
          )
        }
      } finally {
        if (active) setLoading(false)
      }
    }
    loadExecution()
    return () => {
      active = false
    }
  }, [executionId])

  if (loading) {
    return (
      <main className="execution-detail-state" role="status">
        Loading execution…
      </main>
    )
  }

  if (error) {
    return (
      <main className="execution-detail-state execution-detail-error" role="alert">
        <strong>Execution unavailable</strong>
        <p>{error}</p>
        <Link className="execution-back-link" to="/executions">
          Back to execution history
        </Link>
      </main>
    )
  }

  const logs = [...(execution.logs || [])].sort((left, right) =>
    new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime(),
  )
  const errorDetails =
    execution.error ||
    (execution.errorMessage ? { message: execution.errorMessage } : null)

  return (
    <main className="execution-detail-page">
      <header className="execution-detail-header">
        <div>
          <Link className="execution-back-link" to="/executions">
            ← Execution history
          </Link>
          <span className="execution-detail-kicker">Execution detail</span>
          <h1>{execution.workflow?.name || 'Workflow execution'}</h1>
        </div>
        <ExecutionStatusBadge status={execution.status} />
      </header>

      <section className="execution-overview" aria-label="Execution overview">
        <div>
          <span>Execution ID</span>
          <code>{execution.id}</code>
        </div>
        <div>
          <span>Started</span>
          <strong>{formatDate(execution.startedAt)}</strong>
        </div>
        <div>
          <span>Completed</span>
          <strong>{formatDate(execution.completedAt)}</strong>
        </div>
        <div>
          <span>Duration</span>
          <strong>{formatDuration(execution.startedAt, execution.completedAt)}</strong>
        </div>
        {execution.workflow?.id && (
          <Link
            className="execution-workflow-link"
            to={`/workflows/${encodeURIComponent(execution.workflow.id)}/editor`}
          >
            Open workflow
          </Link>
        )}
      </section>

      <div className="execution-payload-grid">
        <section className="execution-panel">
          <h2>Input</h2>
          <JsonViewer value={execution.input} emptyText="No input supplied" />
        </section>
        <section className="execution-panel">
          <h2>Output</h2>
          <JsonViewer value={execution.output} emptyText="No output available" />
        </section>
      </div>

      {execution.status === 'FAILED' && errorDetails && (
        <section className="execution-error-panel" role="alert">
          <h2>Failure details</h2>
          <JsonViewer value={errorDetails} />
        </section>
      )}

      <section className="execution-panel execution-log-panel">
        <h2>Execution logs</h2>
        <ExecutionLogList logs={logs} />
      </section>
    </main>
  )
}

export default ExecutionDetail
