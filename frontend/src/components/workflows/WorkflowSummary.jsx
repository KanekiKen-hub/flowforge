import WorkflowIcon from './WorkflowIcon.jsx'

function WorkflowSummary({ workflows }) {
  const summaries = [
    {
      label: 'Total Workflows',
      count: workflows.length,
      detail: 'In this workspace',
      icon: 'workflows',
      tone: 'violet',
    },
    {
      label: 'Active Workflows',
      count: workflows.filter((workflow) => workflow.status === 'active').length,
      detail: 'Enabled and ready to run',
      icon: 'active',
      tone: 'green',
    },
    {
      label: 'Paused Workflows',
      count: workflows.filter((workflow) => workflow.status === 'paused').length,
      detail: 'Not currently running',
      icon: 'paused',
      tone: 'amber',
    },
  ]

  return (
    <section aria-label="Workflow summary" className="workflow-summary-grid">
      {summaries.map((summary) => (
        <article className="workflow-summary-card" key={summary.label}>
          <div className="workflow-summary-copy">
            <span>{summary.label}</span>
            <strong>{summary.count}</strong>
            <small>{summary.detail}</small>
          </div>
          <span className={`workflow-summary-icon summary-icon-${summary.tone}`}>
            <WorkflowIcon name={summary.icon} size={19} />
          </span>
        </article>
      ))}
    </section>
  )
}

export default WorkflowSummary
