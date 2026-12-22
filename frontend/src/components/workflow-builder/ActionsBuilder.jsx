import { useState } from 'react'
import { actionTypes } from '../../data/workflowBuilderData.js'
import BuilderIcon from './BuilderIcon.jsx'

function ActionConfiguration({ action, onChange }) {
  if (action.type === 'send-email') {
    return (
      <div className="builder-action-fields">
        <label className="builder-field">
          <span>
            Recipient <b className="builder-required">*</b>
          </span>
          <input
            autoComplete="off"
            onChange={(event) => onChange('recipient', event.target.value)}
            placeholder="name@example.com"
            required
            type="email"
            value={action.configuration.recipient}
          />
        </label>
        <label className="builder-field">
          <span>
            Subject <b className="builder-required">*</b>
          </span>
          <input
            onChange={(event) => onChange('subject', event.target.value)}
            placeholder="Email subject"
            required
            type="text"
            value={action.configuration.subject}
          />
        </label>
      </div>
    )
  }

  if (action.type === 'send-notification') {
    return (
      <label className="builder-field">
        <span>
          Notification message <b className="builder-required">*</b>
        </span>
        <textarea
          onChange={(event) => onChange('message', event.target.value)}
          placeholder="Write the notification message"
          required
          rows={2}
          value={action.configuration.message}
        />
      </label>
    )
  }

  if (action.type === 'create-database-record') {
    return (
      <div className="builder-action-fields">
        <label className="builder-field">
          <span>
            Sample table <b className="builder-required">*</b>
          </span>
          <input
            onChange={(event) => onChange('tableName', event.target.value)}
            required
            type="text"
            value={action.configuration.tableName}
          />
        </label>
        <label className="builder-field">
          <span>
            Record information <b className="builder-required">*</b>
          </span>
          <textarea
            onChange={(event) => onChange('recordInfo', event.target.value)}
            placeholder='Example: {"name":"New customer"}'
            required
            rows={2}
            value={action.configuration.recordInfo}
          />
        </label>
      </div>
    )
  }

  return (
    <div className="builder-action-fields">
      <label className="builder-field">
        <span>HTTP method</span>
        <select
          onChange={(event) => onChange('method', event.target.value)}
          value={action.configuration.method}
        >
          <option value="POST">POST</option>
          <option value="GET">GET</option>
          <option value="PUT">PUT</option>
          <option value="PATCH">PATCH</option>
          <option value="DELETE">DELETE</option>
        </select>
      </label>
      <label className="builder-field">
        <span>
          Endpoint <b className="builder-required">*</b>
        </span>
        <input
          onChange={(event) => onChange('endpoint', event.target.value)}
          placeholder="https://example.com/endpoint"
          required
          type="url"
          value={action.configuration.endpoint}
        />
      </label>
    </div>
  )
}

function ActionsBuilder({
  actions,
  onActionTypeChange,
  onAdd,
  onChange,
  onRemove,
}) {
  const [newActionType, setNewActionType] = useState(actionTypes[0].id)

  return (
    <section className="builder-panel builder-actions-panel" aria-labelledby="actions-title">
      <div className="builder-panel-heading">
        <div className="builder-step-heading">
          <span className="builder-step-number">3</span>
          <div>
            <h3 id="actions-title">Actions</h3>
            <p>Choose the steps this workflow would perform.</p>
          </div>
        </div>
        <span className="builder-placeholder-tag">Configuration only</span>
      </div>

      {actions.length === 0 ? (
        <div className="builder-empty-hint">
          <BuilderIcon name="branch" size={18} />
          <span>Add an action to define what happens after the trigger.</span>
        </div>
      ) : (
        <div className="builder-action-list">
          {actions.map((action, index) => {
            const actionDefinition = actionTypes.find(
              (type) => type.id === action.type,
            )

            return (
              <article className="builder-action-card" key={action.id}>
                <div className="builder-action-card-header">
                  <span className="builder-action-number">{index + 1}</span>
                  <span className="builder-action-card-icon">
                    <BuilderIcon name={actionDefinition.icon} size={18} />
                  </span>
                  <div className="builder-action-title">
                    <strong>{actionDefinition.name}</strong>
                    <span>{actionDefinition.description}</span>
                  </div>
                  <label className="builder-action-type">
                    <span className="builder-sr-only">
                      Change action {index + 1} type
                    </span>
                    <select
                      onChange={(event) =>
                        onActionTypeChange(action.id, event.target.value)
                      }
                      value={action.type}
                    >
                      {actionTypes.map((type) => (
                        <option key={type.id} value={type.id}>
                          {type.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    aria-label={`Remove action ${index + 1}`}
                    className="builder-icon-button action-remove"
                    onClick={() => onRemove(action.id)}
                    type="button"
                  >
                    <BuilderIcon name="remove" size={17} />
                  </button>
                </div>
                <div className="builder-action-configuration">
                  <ActionConfiguration
                    action={action}
                    onChange={(field, value) => onChange(action.id, field, value)}
                  />
                </div>
              </article>
            )
          })}
        </div>
      )}

      <div className="builder-add-action">
        <label className="builder-sr-only" htmlFor="new-action-type">
          Action type to add
        </label>
        <select
          id="new-action-type"
          onChange={(event) => setNewActionType(event.target.value)}
          value={newActionType}
        >
          {actionTypes.map((actionType) => (
            <option key={actionType.id} value={actionType.id}>
              {actionType.name}
            </option>
          ))}
        </select>
        <button
          className="builder-secondary-button"
          onClick={() => onAdd(newActionType)}
          type="button"
        >
          <BuilderIcon name="plus" size={16} />
          Add action
        </button>
      </div>
    </section>
  )
}

export default ActionsBuilder
