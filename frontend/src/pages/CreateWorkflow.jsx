import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import ActionsBuilder from '../components/workflow-builder/ActionsBuilder.jsx'
import ConditionsBuilder from '../components/workflow-builder/ConditionsBuilder.jsx'
import TriggerConfiguration from '../components/workflow-builder/TriggerConfiguration.jsx'
import TriggerSelector from '../components/workflow-builder/TriggerSelector.jsx'
import WorkflowDetails from '../components/workflow-builder/WorkflowDetails.jsx'
import WorkflowSummary from '../components/workflow-builder/WorkflowSummary.jsx'
import {
  actionConfigurationDefaults,
  actionTypes,
  triggerTypes,
} from '../data/workflowBuilderData.js'
import { apiRequest } from '../api/client.js'
import './create-workflow.css'

function createLocalId() {
  return `workflow-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 8)}`
}

function isActionConfigured(action) {
  if (action.type === 'send-email') {
    const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
      action.configuration.recipient.trim(),
    )
    return validEmail && action.configuration.subject.trim() !== ''
  }

  if (action.type === 'send-notification') {
    return action.configuration.message.trim() !== ''
  }

  if (action.type === 'create-database-record') {
    return (
      action.configuration.tableName.trim() !== '' &&
      action.configuration.recordInfo.trim() !== ''
    )
  }

  if (action.type === 'http-request') {
    try {
      const endpoint = new URL(action.configuration.endpoint.trim())
      return endpoint.protocol === 'http:' || endpoint.protocol === 'https:'
    } catch {
      return false
    }
  }

  return false
}

function CreateWorkflow() {
  const navigate = useNavigate()
  const [submitting, setSubmitting] = useState(false)
  const [workflowName, setWorkflowName] = useState('')
  const [workflowDescription, setWorkflowDescription] = useState('')
  const [nameError, setNameError] = useState('')
  const [saveError, setSaveError] = useState('')
  const [saveMessage, setSaveMessage] = useState('')
  const [selectedTrigger, setSelectedTrigger] = useState(triggerTypes[0].id)
  const [triggerConfiguration, setTriggerConfiguration] = useState({
    frequency: 'daily',
    formName: 'Contact us',
  })
  const [conditions, setConditions] = useState([])
  const [actions, setActions] = useState([])

  function updateTriggerConfiguration(field, value) {
    setTriggerConfiguration((currentConfiguration) => ({
      ...currentConfiguration,
      [field]: value,
    }))
  }

  function addCondition() {
    setConditions((currentConditions) => [
      ...currentConditions,
      {
        id: createLocalId(),
        field: 'customer_plan',
        operator: 'equals',
        value: '',
      },
    ])
  }

  function updateCondition(conditionId, field, value) {
    setConditions((currentConditions) =>
      currentConditions.map((condition) =>
        condition.id === conditionId
          ? { ...condition, [field]: value }
          : condition,
      ),
    )
  }

  function removeCondition(conditionId) {
    setConditions((currentConditions) =>
      currentConditions.filter((condition) => condition.id !== conditionId),
    )
  }

  function addAction(actionType) {
    const typeDefinition = actionTypes.find((type) => type.id === actionType)
    const configurationDefaults = actionConfigurationDefaults[actionType]

    if (!typeDefinition || !configurationDefaults) {
      return
    }

    setActions((currentActions) => [
      ...currentActions,
      {
        id: createLocalId(),
        type: actionType,
        configuration: { ...configurationDefaults },
      },
    ])
  }

  function changeActionType(actionId, actionType) {
    const configurationDefaults = actionConfigurationDefaults[actionType]

    if (!configurationDefaults) {
      return
    }

    setActions((currentActions) =>
      currentActions.map((action) =>
        action.id === actionId
          ? {
              ...action,
              type: actionType,
              configuration: { ...configurationDefaults },
            }
          : action,
      ),
    )
  }

  function updateActionConfiguration(actionId, field, value) {
    setActions((currentActions) =>
      currentActions.map((action) =>
        action.id === actionId
          ? {
              ...action,
              configuration: {
                ...action.configuration,
                [field]: value,
              },
            }
          : action,
      ),
    )
  }

  function removeAction(actionId) {
    setActions((currentActions) =>
      currentActions.filter((action) => action.id !== actionId),
    )
  }

  async function saveWorkflow(status) {
    if (submitting) return
    setSaveError('')
    setSaveMessage('')

    const trimmedName = workflowName.trim()
    if (!trimmedName) {
      setNameError('Enter a workflow name before continuing.')
      return
    }
    setNameError('')

    if (status === 'active') {
      if (actions.length === 0) {
        setSaveError('Add at least one action before activating this workflow.')
        return
      }

      if (actions.some((action) => !isActionConfigured(action))) {
        setSaveError(
          'Complete the required fields for each action before activating this workflow.',
        )
        return
      }
    }

    const triggerId = createLocalId()
    const conditionNodes = conditions.map((condition) => ({
      id: condition.id,
      type: 'condition',
      position: { x: 130, y: 245 + conditions.indexOf(condition) * 200 },
      data: {
        field: condition.field,
        operator: condition.operator,
        value: condition.value,
      },
    }))
    const actionNodes = actions.map((action, index) => ({
      id: action.id,
      type: 'action',
      position: {
        x: 130,
        y: 245 + (conditions.length + index) * 200,
      },
      data: {
        name: actionTypes.find((item) => item.id === action.type)?.name || 'Action',
        actionType: action.type,
        configuration: { ...action.configuration },
      },
    }))
    const nodes = [
      {
        id: triggerId,
        type: 'trigger',
        position: { x: 130, y: 40 },
        data: {
          name: `${triggerTypes.find((item) => item.id === selectedTrigger)?.name || 'Trigger'} received`,
          triggerType: selectedTrigger,
          configuration: { ...triggerConfiguration },
        },
      },
      ...conditionNodes,
      ...actionNodes,
    ]

    const edges = []
    let previousNode = nodes[0]
    for (const node of [...conditionNodes, ...actionNodes]) {
      edges.push({
        id: `edge-${previousNode.id}-${node.id}`,
        source: previousNode.id,
        sourceHandle: previousNode.type === 'condition' ? 'true' : 'output',
        target: node.id,
        targetHandle: 'input',
        type: 'smoothstep',
      })
      previousNode = node
    }

    const configuration = {
      name: trimmedName,
      description: workflowDescription.trim(),
      status,
      triggerType: selectedTrigger,
      triggerConfig: {
        type: selectedTrigger,
        configuration: { ...triggerConfiguration },
      },
      nodes,
      edges,
    }

    try {
      setSubmitting(true)
      const payload = await apiRequest('/workflows', {
        method: 'POST',
        body: JSON.stringify(configuration),
      })
      const workflowId = payload.data.workflow.id
      navigate(`/workflows/${encodeURIComponent(workflowId)}/editor`, {
        replace: true,
      })
    } catch (error) {
      setSaveError(
        error.message || 'Could not create this workflow.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="workflow-builder-page">
      <header className="workflow-builder-header">
        <div>
          <h2>Create Workflow</h2>
          <p>Configure an automation from trigger to action.</p>
        </div>
        <Link className="workflow-builder-back" to="/workflows">
          Back to workflows
        </Link>
      </header>

      <div className="workflow-builder-grid">
        <div className="workflow-builder-main">
          <WorkflowDetails
            description={workflowDescription}
            name={workflowName}
            nameError={nameError}
            onDescriptionChange={setWorkflowDescription}
            onNameChange={(value) => {
              setWorkflowName(value)
              if (value.trim()) {
                setNameError('')
              }
            }}
          />

          <section className="builder-section" aria-labelledby="trigger-section-title">
            <div className="builder-section-heading">
              <span className="builder-step-number">1</span>
              <div>
                <h3 id="trigger-section-title">Choose a trigger</h3>
                <p>Decide what event should start this workflow.</p>
              </div>
            </div>
            <TriggerSelector
              onSelect={setSelectedTrigger}
              selectedTrigger={selectedTrigger}
            />
            <TriggerConfiguration
              configuration={triggerConfiguration}
              onChange={updateTriggerConfiguration}
              selectedTrigger={selectedTrigger}
            />
          </section>

          <div className="builder-flow-connector" aria-hidden="true" />

          <ConditionsBuilder
            conditions={conditions}
            onAdd={addCondition}
            onChange={updateCondition}
            onRemove={removeCondition}
          />

          <div className="builder-flow-connector" aria-hidden="true" />

          <ActionsBuilder
            actions={actions}
            onActionTypeChange={changeActionType}
            onAdd={addAction}
            onChange={updateActionConfiguration}
            onRemove={removeAction}
          />
        </div>

        <aside className="workflow-builder-sidebar">
          <WorkflowSummary
            actions={actions}
            conditions={conditions}
            selectedTrigger={selectedTrigger}
          />
          <div className="workflow-local-notice">
            <strong>Database-backed workflow</strong>
            <p>
              This workflow is saved to your FlowForge account. Triggers and
              actions are configuration data and integrations are not connected.
            </p>
          </div>
        </aside>
      </div>

      <footer className="workflow-builder-footer">
        <div className="workflow-save-feedback">
          {saveError && (
            <p className="workflow-save-error" role="alert">
              {saveError}
            </p>
          )}
          {saveMessage && (
            <p className="workflow-save-success" role="status">
              {saveMessage}
            </p>
          )}
        </div>
        <div className="workflow-footer-actions">
          <Link className="workflow-cancel-button" to="/workflows">
            Cancel
          </Link>
          <button
            className="workflow-draft-button"
            onClick={() => saveWorkflow('draft')}
            type="button"
            disabled={submitting}
          >
            {submitting ? 'Saving…' : 'Save as Draft'}
          </button>
          <button
            className="workflow-activate-button"
            onClick={() => saveWorkflow('active')}
            type="button"
            disabled={submitting}
          >
            Activate Workflow
          </button>
        </div>
      </footer>
    </div>
  )
}

export default CreateWorkflow
