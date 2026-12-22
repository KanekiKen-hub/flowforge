import {
  conditionFields,
  conditionOperators,
} from '../../data/workflowBuilderData.js'
import BuilderIcon from './BuilderIcon.jsx'

function ConditionsBuilder({ conditions, onAdd, onChange, onRemove }) {
  return (
    <section className="builder-panel builder-optional-panel" aria-labelledby="conditions-title">
      <div className="builder-panel-heading">
        <div className="builder-step-heading">
          <span className="builder-step-number">2</span>
          <div>
            <h3 id="conditions-title">Conditions</h3>
            <p>Optionally continue only when your rules are met.</p>
          </div>
        </div>
        <button
          className="builder-secondary-button"
          onClick={onAdd}
          type="button"
        >
          <BuilderIcon name="plus" size={16} />
          Add condition
        </button>
      </div>

      {conditions.length === 0 ? (
        <div className="builder-empty-hint">
          <BuilderIcon name="branch" size={18} />
          <span>No conditions added. The trigger can continue without extra rules.</span>
        </div>
      ) : (
        <div className="condition-list">
          {conditions.map((condition, index) => (
            <div className="condition-row" key={condition.id}>
              <span className="condition-index">{index + 1}</span>
              <label className="builder-field">
                <span>Field</span>
                <select
                  onChange={(event) =>
                    onChange(condition.id, 'field', event.target.value)
                  }
                  value={condition.field}
                >
                  {conditionFields.map((field) => (
                    <option key={field.value} value={field.value}>
                      {field.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="builder-field">
                <span>Operator</span>
                <select
                  onChange={(event) =>
                    onChange(condition.id, 'operator', event.target.value)
                  }
                  value={condition.operator}
                >
                  {conditionOperators.map((operator) => (
                    <option key={operator.value} value={operator.value}>
                      {operator.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="builder-field">
                <span>Value</span>
                <input
                  onChange={(event) =>
                    onChange(condition.id, 'value', event.target.value)
                  }
                  placeholder="Enter a value"
                  type="text"
                  value={condition.value}
                />
              </label>
              <button
                aria-label={`Remove condition ${index + 1}`}
                className="builder-icon-button condition-remove"
                onClick={() => onRemove(condition.id)}
                type="button"
              >
                <BuilderIcon name="remove" size={17} />
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

export default ConditionsBuilder
