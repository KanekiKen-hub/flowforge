import WorkflowIcon from './WorkflowIcon.jsx'

const statusOptions = [
  { value: 'all', label: 'All statuses' },
  { value: 'active', label: 'Active' },
  { value: 'paused', label: 'Paused' },
  { value: 'draft', label: 'Draft' },
  { value: 'archived', label: 'Archived' },
]

const triggerOptions = [
  { value: 'all', label: 'All trigger types' },
  { value: 'webhook', label: 'Webhook' },
  { value: 'schedule', label: 'Schedule' },
  { value: 'form-submission', label: 'Form Submission' },
  { value: 'new-user-signup', label: 'New User Signup' },
]

function WorkflowFilters({
  hasActiveFilters,
  onClear,
  onSearchChange,
  onStatusChange,
  onTriggerChange,
  searchTerm,
  statusFilter,
  triggerFilter,
}) {
  return (
    <section aria-label="Search and filter workflows" className="workflow-filters">
      <label className="workflow-search">
        <WorkflowIcon className="workflow-search-icon" name="search" size={18} />
        <span className="workflow-sr-only">Search workflows by name</span>
        <input
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder="Search workflows..."
          type="search"
          value={searchTerm}
        />
      </label>

      <label className="workflow-filter-select">
        <span className="workflow-sr-only">Filter by status</span>
        <select
          onChange={(event) => onStatusChange(event.target.value)}
          value={statusFilter}
        >
          {statusOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>

      <label className="workflow-filter-select">
        <span className="workflow-sr-only">Filter by trigger type</span>
        <select
          onChange={(event) => onTriggerChange(event.target.value)}
          value={triggerFilter}
        >
          {triggerOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>

      {hasActiveFilters && (
        <button className="workflow-clear-filters" onClick={onClear} type="button">
          Clear filters
        </button>
      )}
    </section>
  )
}

export default WorkflowFilters
