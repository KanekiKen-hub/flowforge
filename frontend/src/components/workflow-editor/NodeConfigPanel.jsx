import {
  actionConfigurationDefaults,
  actionTypes,
  conditionFields,
  conditionOperators,
  triggerTypes,
} from '../../data/workflowBuilderData.js'
import { useEffect, useState } from 'react'
import { apiRequest } from '../../api/client.js'

function NodeConfigPanel({ node, workflowId, onChange, onDelete }) {
  const [webhook, setWebhook] = useState(null)
  const [webhookLoading, setWebhookLoading] = useState(false)
  const [webhookError, setWebhookError] = useState('')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (node?.type !== 'trigger' ||
      node.data?.triggerType !== 'webhook' ||
      !workflowId) {
      return
    }
    let active = true
    async function loadWebhook() {
      setWebhookLoading(true)
      setWebhookError('')
      try {
        const payload = await apiRequest(
          `/workflows/${encodeURIComponent(workflowId)}/webhook`,
        )
        if (active) setWebhook(payload.data.webhook)
      } catch (error) {
        if (active) setWebhookError(error.message || 'Unable to load webhook settings.')
      } finally {
        if (active) setWebhookLoading(false)
      }
    }
    loadWebhook()
    return () => {
      active = false
    }
  }, [node?.type, node?.data?.triggerType, workflowId])

  async function toggleWebhook() {
    if (!workflowId) return
    setWebhookLoading(true)
    setWebhookError('')
    try {
      const payload = await apiRequest(
        `/workflows/${encodeURIComponent(workflowId)}/webhook/${webhook?.webhookEnabled ? 'disable' : 'enable'}`,
        { method: 'POST' },
      )
      setWebhook(payload.data.webhook)
    } catch (error) {
      setWebhookError(error.message || 'Unable to update webhook settings.')
    } finally {
      setWebhookLoading(false)
    }
  }

  async function copyWebhookUrl() {
    if (!webhook?.webhookUrl) return
    await navigator.clipboard.writeText(webhook.webhookUrl)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1500)
  }

  if (!node) {
    return (
      <aside className="workflow-editor-config">
        <div className="workflow-editor-panel-heading">
          <h2>Configure step</h2>
          <p>Select a node on the canvas to edit its settings.</p>
        </div>
        <div className="workflow-editor-config-empty">
          Your selected node’s settings will appear here.
        </div>
      </aside>
    )
  }

  const update = (field, value) => onChange(node.id, field, value)
  const updateConfiguration = (field, value) =>
    onChange(node.id, `configuration.${field}`, value)

  return (
    <aside aria-label="Selected node configuration" className="workflow-editor-config">
      <div className="workflow-editor-panel-heading">
        <h2>Configure {node.type}</h2>
        <p>Changes update the selected canvas node.</p>
      </div>

      {node.type === 'trigger' && (
        <>
          <label className="workflow-editor-field">
            <span>Trigger name</span>
            <input
              onChange={(event) => update('name', event.target.value)}
              value={node.data.name}
            />
          </label>
          {node.data.triggerType === 'webhook' && (
            <section className="workflow-webhook-config" aria-label="Webhook settings">
              <div className="workflow-webhook-heading">
                <strong>Webhook trigger</strong>
                <span>{webhook?.webhookEnabled ? 'Enabled' : 'Disabled'}</span>
              </div>
              {webhookLoading && <p>Loading webhook settings…</p>}
              {webhookError && <p role="alert">{webhookError}</p>}
              {webhook?.webhookUrl && (
                <div className="workflow-webhook-url">
                  <code>{webhook.webhookUrl}</code>
                  <button type="button" onClick={copyWebhookUrl}>
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
              )}
              {webhook?.webhookEnabled && (
                <p>Send a POST request with a JSON object payload.</p>
              )}
              <pre>{'{\n  "orderId": 12345,\n  "customer": "John",\n  "amount": 2500\n}'}</pre>
              <button
                className="workflow-webhook-toggle"
                type="button"
                onClick={toggleWebhook}
                disabled={webhookLoading}
              >
                {webhook?.webhookEnabled ? 'Disable webhook' : 'Enable webhook'}
              </button>
            </section>
          )}
          <label className="workflow-editor-field">
            <span>Trigger type</span>
            <select
              onChange={(event) => update('triggerType', event.target.value)}
              value={node.data.triggerType}
            >
              {triggerTypes.map((trigger) => (
                <option key={trigger.id} value={trigger.id}>{trigger.name}</option>
              ))}
            </select>
          </label>
        </>
      )}

      {node.type === 'condition' && (
        <>
          <label className="workflow-editor-field">
            <span>Field</span>
            <select
              onChange={(event) => update('field', event.target.value)}
              value={node.data.field}
            >
              {conditionFields.map((field) => (
                <option key={field.value} value={field.value}>{field.label}</option>
              ))}
            </select>
          </label>
          <label className="workflow-editor-field">
            <span>Operator</span>
            <select
              onChange={(event) => update('operator', event.target.value)}
              value={node.data.operator}
            >
              {conditionOperators.map((operator) => (
                <option key={operator.value} value={operator.value}>{operator.label}</option>
              ))}
            </select>
          </label>
          <label className="workflow-editor-field">
            <span>Comparison value</span>
            <input
              onChange={(event) => update('value', event.target.value)}
              value={node.data.value}
            />
          </label>
        </>
      )}

      {node.type === 'action' && (
        <>
          <label className="workflow-editor-field">
            <span>Action type</span>
            <select
              onChange={(event) => {
                const actionType = event.target.value
                const definition = actionTypes.find((action) => action.id === actionType)
                update('actionType', actionType)
                update('configuration', actionConfigurationDefaults[actionType] || {})
                update('name', definition?.name || 'Action')
              }}
              value={node.data.actionType}
            >
              {actionTypes.map((action) => (
                <option key={action.id} value={action.id}>{action.name}</option>
              ))}
            </select>
          </label>
          {renderActionConfiguration(node.data, updateConfiguration)}
        </>
      )}

      <button
        className="workflow-editor-delete-node"
        onClick={() => onDelete(node.id)}
        type="button"
      >
        Delete selected node
      </button>
    </aside>
  )
}

function renderActionConfiguration(data, updateConfiguration) {
  const configuration = data.configuration || {}
  if (data.actionType === 'transform') {
    const operations = Array.isArray(configuration.operations)
      ? configuration.operations
      : []

    function updateOperation(index, nextOperation) {
      updateConfiguration(
        'operations',
        operations.map((operation, operationIndex) =>
          operationIndex === index ? nextOperation : operation,
        ),
      )
    }

    function updateOperationField(index, field, value) {
      updateOperation(index, { ...operations[index], [field]: value })
    }

    function addOperation() {
      updateConfiguration('operations', [
        ...operations,
        { type: 'set-field', path: 'output', value: '' },
      ])
    }

    function removeOperation(index) {
      updateConfiguration(
        'operations',
        operations.filter((_operation, operationIndex) => operationIndex !== index),
      )
    }

    function moveOperation(index, offset) {
      const nextIndex = index + offset
      if (nextIndex < 0 || nextIndex >= operations.length) return
      const reordered = [...operations]
      const [operation] = reordered.splice(index, 1)
      reordered.splice(nextIndex, 0, operation)
      updateConfiguration('operations', reordered)
    }

    return (
      <div className="workflow-transform-config">
        <div className="workflow-http-section-title">Transformation steps</div>
        {operations.length === 0 && (
          <p className="workflow-transform-empty">Add a transformation step.</p>
        )}
        {operations.map((operation, index) => (
          <div className="workflow-transform-step" key={`transform-${index}`}>
            <div className="workflow-transform-step-header">
              <strong>Step {index + 1}</strong>
              <div>
                <button type="button" onClick={() => moveOperation(index, -1)}>Up</button>
                <button type="button" onClick={() => moveOperation(index, 1)}>Down</button>
                <button type="button" onClick={() => removeOperation(index)}>Delete</button>
              </div>
            </div>
            <label className="workflow-editor-field">
              <span>Operation</span>
              <select
                value={operation.type || 'set-field'}
                onChange={(event) =>
                  updateOperationField(index, 'type', event.target.value)
                }
              >
                <option value="set-field">Set Field</option>
                <option value="rename-field">Rename Field</option>
                <option value="remove-field">Remove Field</option>
                <option value="copy-field">Copy Field</option>
                <option value="concatenate">Concatenate</option>
                <option value="arithmetic">Arithmetic</option>
                <option value="string-operation">String Operation</option>
                <option value="array-operation">Array Operation</option>
                <option value="build-object">Build Object</option>
                <option value="conditional-value">Conditional Value</option>
              </select>
            </label>
            <label className="workflow-editor-field">
              <span>Operation JSON configuration</span>
              <textarea
                rows={7}
                value={JSON.stringify(operation, null, 2)}
                onChange={(event) => {
                  try {
                    updateOperation(index, JSON.parse(event.target.value))
                  } catch {
                    return
                  }
                }}
              />
            </label>
          </div>
        ))}
        <button type="button" onClick={addOperation}>Add transformation step</button>
        <div className="workflow-http-help">
          Dynamic values support <code>{'{{trigger.customer.name}}'}</code>,{' '}
          <code>{'{{nodeId.body.status}}'}</code>, or{' '}
          <code>{'{{nodes.nodeId.body.status}}'}</code>. No JavaScript expressions are evaluated.
        </div>
      </div>
    )
  }
  if (data.actionType === 'http-request') {
    const headers = Array.isArray(configuration.headers)
      ? configuration.headers
      : []
    const queryParams = Array.isArray(configuration.queryParams)
      ? configuration.queryParams
      : []

    function updateKeyValues(field, index, key, value) {
      const current = field === 'headers' ? headers : queryParams
      const updated = current.map((item, itemIndex) =>
        itemIndex === index ? { key, value } : item,
      )
      updateConfiguration(field, updated)
    }

    function addKeyValue(field) {
      const current = field === 'headers' ? headers : queryParams
      updateConfiguration(field, [...current, { key: '', value: '' }])
    }

    function removeKeyValue(field, index) {
      const current = field === 'headers' ? headers : queryParams
      updateConfiguration(
        field,
        current.filter((_item, itemIndex) => itemIndex !== index),
      )
    }

    function renderKeyValues(field, title) {
      const current = field === 'headers' ? headers : queryParams
      return (
        <div className="workflow-http-key-values">
          <div className="workflow-http-section-title">{title}</div>
          {current.map((item, index) => (
            <div className="workflow-http-row" key={`${field}-${index}`}>
              <input
                aria-label={`${title} key ${index + 1}`}
                value={item.key || ''}
                onChange={(event) =>
                  updateKeyValues(field, index, event.target.value, item.value || '')
                }
              />
              <input
                aria-label={`${title} value ${index + 1}`}
                value={item.value || ''}
                onChange={(event) =>
                  updateKeyValues(field, index, item.key || '', event.target.value)
                }
              />
              <button
                type="button"
                onClick={() => removeKeyValue(field, index)}
              >
                Remove
              </button>
            </div>
          ))}
          <button type="button" onClick={() => addKeyValue(field)}>
            Add {title}
          </button>
        </div>
      )
    }

    return (
      <div className="workflow-http-config">
        <label className="workflow-editor-field">
          <span>HTTP method</span>
          <select
            onChange={(event) => updateConfiguration('method', event.target.value)}
            value={configuration.method || 'POST'}
          >
            {['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((method) => (
              <option key={method} value={method}>{method}</option>
            ))}
          </select>
        </label>
        <label className="workflow-editor-field">
          <span>Request URL</span>
          <input
            type="url"
            value={configuration.url || configuration.endpoint || ''}
            onChange={(event) => updateConfiguration('url', event.target.value)}
            placeholder="https://api.example.com/v1/orders"
          />
        </label>
        {renderKeyValues('headers', 'Header')}
        {renderKeyValues('queryParams', 'Query parameter')}
        <label className="workflow-editor-field">
          <span>JSON request body</span>
          <textarea
            value={
              typeof configuration.body === 'string'
                ? configuration.body
                : JSON.stringify(configuration.body ?? {}, null, 2)
            }
            onChange={(event) => updateConfiguration('body', event.target.value)}
            rows={6}
          />
        </label>
        <label className="workflow-editor-field">
          <span>Timeout (milliseconds)</span>
          <input
            type="number"
            min="100"
            max="30000"
            value={configuration.timeout ?? 10000}
            onChange={(event) =>
              updateConfiguration('timeout', Number(event.target.value))
            }
          />
        </label>
        <div className="workflow-http-help">
          Dynamic values: <code>{'{{trigger.orderId}}'}</code>,{' '}
          <code>{'{{trigger.customer}}'}</code>, or{' '}
          <code>{'{{nodeId.body.status}}'}</code>
        </div>
      </div>
    )
  }

  const fields = {
    'send-email': [
      ['recipient', 'Recipient', 'email'],
      ['subject', 'Subject', 'text'],
    ],
    'send-notification': [['message', 'Notification message', 'text']],
    'create-database-record': [
      ['tableName', 'Sample table', 'text'],
      ['recordInfo', 'Record information', 'text'],
    ],
    'http-request': [
      ['method', 'HTTP method', 'method'],
      ['endpoint', 'Endpoint', 'url'],
    ],
  }[data.actionType] || []

  return fields.map(([field, label, type]) => (
    <label className="workflow-editor-field" key={field}>
      <span>{label}</span>
      {type === 'method' ? (
        <select
          onChange={(event) => updateConfiguration(field, event.target.value)}
          value={configuration[field] || 'POST'}
        >
          {['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((method) => (
            <option key={method} value={method}>{method}</option>
          ))}
        </select>
      ) : (
        <input
          onChange={(event) => updateConfiguration(field, event.target.value)}
          type={type}
          value={configuration[field] || ''}
        />
      )}
    </label>
  ))
}

export default NodeConfigPanel
