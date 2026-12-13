import { useState } from 'react'
import WorkflowFilters from '../components/workflows/WorkflowFilters.jsx'
import WorkflowHeader from '../components/workflows/WorkflowHeader.jsx'
import WorkflowSummary from '../components/workflows/WorkflowSummary.jsx'
import WorkflowTable from '../components/workflows/WorkflowTable.jsx'
import { initialWorkflows } from '../data/workflowsData.js'
import './workflows.css'

function Workflows() {
  const [workflows, setWorkflows] = useState(initialWorkflows)
  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [triggerFilter, setTriggerFilter] = useState('all')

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

  function toggleWorkflowStatus(workflowId) {
    setWorkflows((currentWorkflows) =>
      currentWorkflows.map((workflow) => {
        if (workflow.id !== workflowId) {
          return workflow
        }

        return {
          ...workflow,
          status: workflow.status === 'active' ? 'paused' : 'active',
        }
      }),
    )
  }

  return (
    <div className="workflows-page">
      <WorkflowHeader />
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
      <WorkflowTable
        filteredWorkflows={filteredWorkflows}
        onToggleStatus={toggleWorkflowStatus}
        totalWorkflows={workflows.length}
      />
    </div>
  )
}

export default Workflows
