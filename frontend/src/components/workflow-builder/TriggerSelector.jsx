import { triggerTypes } from '../../data/workflowBuilderData.js'
import BuilderIcon from './BuilderIcon.jsx'

function TriggerSelector({ onSelect, selectedTrigger }) {
  return (
    <div className="trigger-options" role="group" aria-label="Trigger type">
      {triggerTypes.map((trigger) => {
        const isSelected = selectedTrigger === trigger.id

        return (
          <button
            aria-pressed={isSelected}
            className={`trigger-option${isSelected ? ' trigger-option-selected' : ''}`}
            key={trigger.id}
            onClick={() => onSelect(trigger.id)}
            type="button"
          >
            <span className="trigger-option-icon">
              <BuilderIcon name={trigger.icon} size={19} />
            </span>
            <span className="trigger-option-copy">
              <strong>{trigger.name}</strong>
              <span>{trigger.description}</span>
            </span>
            <span className="trigger-option-radio" aria-hidden="true" />
          </button>
        )
      })}
    </div>
  )
}

export default TriggerSelector
