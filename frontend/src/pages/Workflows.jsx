import { useEffect, useState } from 'react'
import WorkflowFilters from '../components/workflows/WorkflowFilters.jsx'
import WorkflowHeader from '../components/workflows/WorkflowHeader.jsx'
import WorkflowSummary from '../components/workflows/WorkflowSummary.jsx'
import WorkflowTable from '../components/workflows/WorkflowTable.jsx'
import { apiRequest } from '../api/client.js'
import './workflows.css'

function Workflows() {
  const [workflows, setWorkflows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [actionError, setActionError] = useState('')
  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [triggerFilter, setTriggerFilter] = useState('all')
  const [actionId, setActionId] = useState('')

  async function fetchWorkflows() {
    setLoading(true)
    setError('')
    try {
      const payload = await apiRequest('/workflows?limit=100')
      setWorkflows(payload.data.items)
    } catch (requestError) {
      setError(requestError.message || 'Unable to load workflows.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    async function load() {
      try {
        const payload = await apiRequest('/workflows?limit=100')
        if (active) setWorkflows(payload.data.items)
      } catch (requestError) {
        if (active) setError(requestError.message || 'Unable to load workflows.')
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    return () => {
      active = false
    }
  }, [])

  const filteredWorkflows = workflows.filter((workflow) => {
    const matchesName = workflow.name
      .toLowerCase()
      .includes(searchTerm.trim().toLowerCase())
    const matchesStatus =
      statusFilter === 'all' || workflow.status === statusFilter
    const matchesTrigger =
      triggerFilter === 'all' || workflow.triggerType === triggerFilter
    return matchesName && matchesStatus && matchesTrigger
  })

  const hasActiveFilters =
    searchTerm.trim() !== '' ||
    statusFilter !== 'all' ||
    triggerFilter !== 'all'

  function clearFilters() {
    setSearchTerm('')
    setStatusFilter('all')
    setTriggerFilter('all')
  }

  async function toggleWorkflowStatus(workflowId) {
    setActionError('')
    setActionId(workflowId)
    const workflow = workflows.find((item) => item.id === workflowId)
    if (!workflow) return
    const status = workflow.status === 'active' ? 'paused' : 'active'
    try {
      const payload = await apiRequest(`/workflows/${encodeURIComponent(workflowId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      })
      setWorkflows((current) =>
        current.map((item) =>
          item.id === workflowId
            ? { ...item, ...payload.data.workflow }
            : item,
        ),
      )
    } catch (requestError) {
      setActionError(requestError.message || 'Unable to update workflow status.')
    } finally {
      setActionId('')
    }
  }

  async function deleteWorkflow(workflowId) {
    setActionError('')
    setActionId(workflowId)
    try {
      await apiRequest(`/workflows/${encodeURIComponent(workflowId)}`, {
        method: 'DELETE',
      })
      setWorkflows((current) => current.filter((item) => item.id !== workflowId))
    } catch (requestError) {
      setActionError(requestError.message || 'Unable to delete workflow.')
    } finally {
      setActionId('')
    }
  }

  return (
    <div className="workflows-page">
      <WorkflowHeader onRefresh={fetchWorkflows} refreshing={loading} />
      {error ? (
        <section className="workflow-list-error" role="alert">
          <strong>Could not load workflows</strong>
          <p>{error}</p>
          <button type="button" onClick={fetchWorkflows}>Try again</button>
        </section>
      ) : (
        <>
          <WorkflowSummary workflows={workflows} />
          <WorkflowFilters
            hasActiveFilters={hasActiveFilters}
            onClear={clearFilters}
            onSearchChange={setSearchTerm}
            onStatusChange={setStatusFilter}
            onTriggerChange={setTriggerFilter}
            searchTerm={searchTerm}
            statusFilter={statusFilter}
            triggerFilter={triggerFilter}
          />
          {actionError && (
            <p className="workflow-list-error-inline" role="alert">{actionError}</p>
          )}
          <WorkflowTable
            filteredWorkflows={filteredWorkflows}
            onDelete={deleteWorkflow}
            onToggleStatus={toggleWorkflowStatus}
            totalWorkflows={workflows.length}
            busyWorkflowId={actionId}
            loading={loading}
          />
        </>
      )}
    </div>
  )
}

export default Workflows
