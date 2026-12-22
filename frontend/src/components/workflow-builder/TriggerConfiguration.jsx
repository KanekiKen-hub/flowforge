import { triggerTypes } from '../../data/workflowBuilderData.js'

const sampleForms = ['Contact us', 'Product feedback', 'Request a demo']

function TriggerConfiguration({ configuration, onChange, selectedTrigger }) {
  const selectedType = triggerTypes.find(
    (trigger) => trigger.id === selectedTrigger,
  )

  if (!selectedType) {
    return null
  }

  return (
    <div className="trigger-configuration">
      <div className="trigger-configuration-heading">
        <span className="builder-config-label">Trigger setup</span>
        <span className="builder-placeholder-tag">Configuration only</span>
      </div>

      {selectedTrigger === 'webhook' && (
        <div className="builder-config-grid">
          <div className="builder-field">
            <label htmlFor="webhook-url">Example webhook URL</label>
            <input
              id="webhook-url"
              readOnly
              value="https://example.com/flowforge/webhook-placeholder"
            />
            <span className="builder-field-hint">
              Placeholder only · no webhook is registered.
            </span>
          </div>
          <div className="builder-field">
            <label htmlFor="webhook-method">HTTP method</label>
            <input id="webhook-method" readOnly value="POST" />
          </div>
        </div>
      )}

      {selectedTrigger === 'scheduled' && (
        <div className="builder-field builder-config-narrow">
          <label htmlFor="schedule-frequency">Frequency</label>
          <select
            id="schedule-frequency"
            onChange={(event) => onChange('frequency', event.target.value)}
            value={configuration.frequency}
          >
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
          </select>
          <span className="builder-field-hint">
            This schedule is a preview and will not run.
          </span>
        </div>
      )}

      {selectedTrigger === 'form-submission' && (
        <div className="builder-field builder-config-narrow">
          <label htmlFor="sample-form">Sample form</label>
          <select
            id="sample-form"
            onChange={(event) => onChange('formName', event.target.value)}
            value={configuration.formName}
          >
            {sampleForms.map((formName) => (
              <option key={formName} value={formName}>
                {formName}
              </option>
            ))}
          </select>
          <span className="builder-field-hint">
            Choose a sample form for this configuration.
          </span>
        </div>
      )}

      {selectedTrigger === 'new-user-signup' && (
        <p className="trigger-explanation">
          This trigger represents a new user joining your FlowForge workspace.
          It is a preview event and is not connected to a user system.
        </p>
      )}
    </div>
  )
}

export default TriggerConfiguration
