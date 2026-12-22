import { triggerTypes } from '../../data/workflowBuilderData.js'
import BuilderIcon from './BuilderIcon.jsx'

function WorkflowSummary({ actions, conditions, selectedTrigger }) {
  const triggerName =
    triggerTypes.find((trigger) => trigger.id === selectedTrigger)?.name ||
    'Select a trigger'

  return (
    <section className="builder-summary-card" aria-labelledby="builder-summary-title">
      <div className="builder-summary-heading">
        <span className="builder-summary-heading-icon">
          <BuilderIcon name="branch" size={18} />
        </span>
        <div>
          <h3 id="builder-summary-title">Workflow summary</h3>
          <p>Live configuration preview</p>
        </div>
      </div>

      <ol className="builder-summary-flow">
        <li>
          <span className="builder-summary-label">WHEN</span>
          <strong>{triggerName}</strong>
          <span className="builder-summary-description">
            Trigger event selected
          </span>
        </li>
        <li>
          <span className="builder-summary-label">IF</span>
          <strong>
            {conditions.length === 0
              ? 'No conditions'
              : `${conditions.length} ${conditions.length === 1 ? 'condition' : 'conditions'}`}
          </strong>
          <span className="builder-summary-description">
            Optional rules
          </span>
        </li>
        <li>
          <span className="builder-summary-label">THEN</span>
          <strong>
            {actions.length === 0
              ? 'No actions'
              : `${actions.length} ${actions.length === 1 ? 'action' : 'actions'}`}
          </strong>
          <span className="builder-summary-description">
            Configuration only
          </span>
        </li>
      </ol>

      <div className="builder-summary-disclaimer">
        This is a local preview. The workflow will not execute.
      </div>
    </section>
  )
}

export default WorkflowSummary
