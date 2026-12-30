import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useEdgesState, useNodesState } from '@xyflow/react'
import NodeConfigPanel from '../components/workflow-editor/NodeConfigPanel.jsx'
import NodeToolbar from '../components/workflow-editor/NodeToolbar.jsx'
import WorkflowCanvas from '../components/workflow-editor/WorkflowCanvas.jsx'
import WorkflowSchedulePanel from '../components/workflow-editor/WorkflowSchedulePanel.jsx'
import {
  actionConfigurationDefaults,
  actionTypes,
  conditionFields,
  conditionOperators,
  triggerTypes,
} from '../data/workflowBuilderData.js'
import { apiRequest } from '../api/client.js'
import './workflow-editor.css'

function createLocalId() {
  return `node-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function findAvailablePosition(nodes) {
  const columns = [-100, 360]
  const rowCount = nodes.length + 1

  for (let row = 0; row < rowCount; row += 1) {
    for (const x of columns) {
      const y = 40 + row * 180
      const overlaps = nodes.some((node) => {
        const nodeHeight = node.type === 'condition' ? 150 : 135
        return (
          x < node.position.x + 220 &&
          x + 220 > node.position.x &&
          y < node.position.y + nodeHeight &&
          y + 150 > node.position.y
        )
      })

      if (!overlaps) return { x, y }
    }
  }

  return { x: 360, y: 40 + rowCount * 180 }
}

function validateWorkflow(nodes, edges) {
  const triggers = nodes.filter((node) => node.type === 'trigger')
  const errors = []

  if (triggers.length !== 1) {
    errors.push(`Add exactly one Trigger node. The canvas currently has ${triggers.length}.`)
  }

  const nodeById = new Map(nodes.map((node) => [node.id, node]))
  const incomingNodeIds = new Set()
  const validEdges = []

  edges.forEach((edge) => {
    const source = nodeById.get(edge.source)
    const target = nodeById.get(edge.target)
    const validSourceHandle =
      source?.type === 'condition'
        ? ['true', 'false'].includes(edge.sourceHandle)
        : source?.type === 'trigger' || source?.type === 'action'
          ? edge.sourceHandle === 'output'
          : false
    const isValid =
      source &&
      target &&
      source.id !== target.id &&
      target.type !== 'trigger' &&
      validSourceHandle &&
      edge.targetHandle === 'input'

    if (!isValid) {
      errors.push('Remove invalid connections, including self-connections or connections into a Trigger.')
    } else {
      incomingNodeIds.add(target.id)
      validEdges.push(edge)
    }
  })

  nodes
    .filter((node) => node.type === 'condition' || node.type === 'action')
    .forEach((node) => {
      if (!incomingNodeIds.has(node.id)) {
        errors.push(`Connect the ${node.type} node “${node.data.name || node.type}” to a previous step.`)
      }
    })

  if (triggers.length === 1) {
    const reachable = new Set([triggers[0].id])
    let changed = true
    while (changed) {
      changed = false
      validEdges.forEach((edge) => {
        if (reachable.has(edge.source) && !reachable.has(edge.target)) {
          reachable.add(edge.target)
          changed = true
        }
      })
    }

    if (nodes.some((node) => !reachable.has(node.id))) {
      errors.push('Connect every step to the Trigger so the whole workflow is reachable.')
    }
  }

  return [...new Set(errors)]
}

function WorkflowEditor() {
  const { workflowId: routeWorkflowId } = useParams()
  const navigate = useNavigate()
  const [workflowId] = useState(routeWorkflowId)
  const [workflowName, setWorkflowName] = useState('')
  const [description, setDescription] = useState('')
  const [status, setStatus] = useState('draft')
  const [nodes, setNodes, onNodesChange] = useNodesState([])
  const [edges, setEdges, onEdgesChange] = useEdgesState([])
  const [selectedNodeId, setSelectedNodeId] = useState(null)
  const [validationErrors, setValidationErrors] = useState([])
  const [saveMessage, setSaveMessage] = useState('')
  const [saveError, setSaveError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [baseline, setBaseline] = useState('')

  useEffect(() => {
    if (!routeWorkflowId || routeWorkflowId === 'new') {
      navigate('/workflows/new', { replace: true })
      return
    }

    let active = true
    async function loadWorkflow() {
      setLoading(true)
      setLoadError('')
      try {
        const payload = await apiRequest(
          `/workflows/${encodeURIComponent(routeWorkflowId)}`,
        )
        if (!active) return
        const workflow = payload.data.workflow
        const loadedNodes = workflow.nodes.map((node) => ({
          id: node.id,
          type: node.type,
          position: { x: node.positionX, y: node.positionY },
          data: {
            name: node.name,
            ...(isPlainObject(node.config) ? node.config : {}),
          },
          selected: false,
          dragging: false,
        }))
        const loadedEdges = workflow.edges.map((edge) => ({
          id: edge.id,
          source: edge.sourceNodeId,
          target: edge.targetNodeId,
          sourceHandle: edge.sourceHandle || undefined,
          targetHandle: edge.targetHandle || undefined,
          type: 'smoothstep',
          selected: false,
        }))
        setNodes(loadedNodes)
        setEdges(loadedEdges)
        setWorkflowName(workflow.name)
        setDescription(workflow.description || '')
        setStatus(workflow.status)
        setBaseline(JSON.stringify({
          name: workflow.name,
          description: workflow.description || '',
          status: workflow.status,
          nodes: loadedNodes,
          edges: loadedEdges,
        }))
      } catch (error) {
        if (!active) return
        setLoadError(error.status === 404
          ? 'Workflow not found or it is not accessible.'
          : error.message || 'Unable to load this workflow.')
      } finally {
        if (active) setLoading(false)
      }
    }
    loadWorkflow()
    return () => {
      active = false
    }
  }, [navigate, routeWorkflowId, setEdges, setNodes])

  const currentSnapshot = JSON.stringify({
    name: workflowName,
    description,
    status,
    nodes,
    edges,
  })
  const unsavedChanges = Boolean(baseline) && baseline !== currentSnapshot

  useEffect(() => {
    if (!unsavedChanges) return undefined
    function warnBeforeLeaving(event) {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warnBeforeLeaving)
    return () => window.removeEventListener('beforeunload', warnBeforeLeaving)
  }, [unsavedChanges])

  if (loading) {
    return (
      <main className="workflow-editor-load-state" role="status">
        Loading workflow…
      </main>
    )
  }

  if (loadError) {
    return (
      <main className="workflow-editor-load-state" role="alert">
        <strong>Workflow unavailable</strong>
        <p>{loadError}</p>
        <Link to="/workflows">Back to workflows</Link>
      </main>
    )
  }

  const selectedNode = nodes.find((node) => node.id === selectedNodeId) || null
  const hasTrigger = nodes.some((node) => node.type === 'trigger')

  function addNode(type) {
    if (type === 'trigger' && hasTrigger) return

    const id = createLocalId()
    const position = findAvailablePosition(nodes)
    const dataByType = {
      trigger: {
        name: 'Webhook received',
        triggerType: triggerTypes[0].id,
        configuration: {},
      },
      condition: {
        field: conditionFields[0].value,
        operator: conditionOperators[0].value,
        value: '',
      },
      action: {
        name: actionTypes[0].name,
        actionType: actionTypes[0].id,
        configuration: { ...actionConfigurationDefaults[actionTypes[0].id] },
      },
    }

    setNodes((currentNodes) => [
      ...currentNodes.map((node) => ({ ...node, selected: false })),
      { id, type, position, data: dataByType[type], selected: true },
    ])
    setSelectedNodeId(id)
  }

  function updateNode(nodeId, field, value) {
    setNodes((currentNodes) =>
      currentNodes.map((node) => {
        if (node.id !== nodeId) return node

        if (field.startsWith('configuration.')) {
          const configurationField = field.slice('configuration.'.length)
          return {
            ...node,
            data: {
              ...node.data,
              configuration: {
                ...node.data.configuration,
                [configurationField]: value,
              },
            },
          }
        }

        return {
          ...node,
          data:
            field === 'configuration'
              ? { ...node.data, configuration: value }
              : { ...node.data, [field]: value },
        }
      }),
    )
  }

  function deleteNode(nodeId) {
    setNodes((currentNodes) => currentNodes.filter((node) => node.id !== nodeId))
    setEdges((currentEdges) =>
      currentEdges.filter((edge) => edge.source !== nodeId && edge.target !== nodeId),
    )
    setSelectedNodeId(null)
  }

  function updateNodes(changes) {
    onNodesChange(changes)
    const changeList = Array.from(changes)
    const removedIds = new Set(
      changeList.filter((change) => change.type === 'remove').map((change) => change.id),
    )
    if (removedIds.has(selectedNodeId)) setSelectedNodeId(null)
    if (removedIds.size > 0) {
      setEdges((currentEdges) =>
        currentEdges.filter(
          (edge) => !removedIds.has(edge.source) && !removedIds.has(edge.target),
        ),
      )
    }
  }

  function validateConnection(connection) {
    if (!connection.source || !connection.target || connection.source === connection.target) {
      return false
    }

    const sourceNode = nodes.find((node) => node.id === connection.source)
    const targetNode = nodes.find((node) => node.id === connection.target)
    if (!sourceNode || !targetNode || targetNode.type === 'trigger') return false

    const sourceHandleIsValid =
      sourceNode.type === 'condition'
        ? ['true', 'false'].includes(connection.sourceHandle)
        : connection.sourceHandle === 'output'
    if (!sourceHandleIsValid || connection.targetHandle !== 'input') return false

    const visited = new Set([connection.target])
    const stack = [connection.target]
    while (stack.length > 0) {
      const currentId = stack.pop()
      edges.forEach((edge) => {
        if (edge.source === currentId && !visited.has(edge.target)) {
          visited.add(edge.target)
          stack.push(edge.target)
        }
      })
    }
    return !visited.has(connection.source)
  }

  async function saveWorkflow(nextStatus = status, activating = false) {
    if (saving) return
    setSaveError('')
    setSaveMessage('')
    const errors = validateWorkflow(nodes, edges)
    setValidationErrors(errors)

    if (activating && errors.length > 0) {
      setSaveError('Fix the workflow validation issues before activating.')
      return
    }

    const savedStatus = errors.length > 0 ? 'draft' : nextStatus
    const savedName = workflowName.trim() || 'Untitled workflow'
    setSaving(true)
    try {
      await apiRequest(`/workflows/${encodeURIComponent(workflowId)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: savedName,
          description,
          status: savedStatus,
        }),
      })
      await apiRequest(
        `/workflows/${encodeURIComponent(workflowId)}/definition`,
        {
          method: 'PUT',
          body: JSON.stringify({
            nodes: nodes.map((node) => ({
              ...node,
              name: node.data?.name,
              config: node.data,
              position: node.position,
              selected: undefined,
              dragging: undefined,
            })),
            edges: edges.map((edge) => ({
              ...edge,
              selected: undefined,
            })),
          }),
        },
      )
      setStatus(savedStatus)
      setWorkflowName(savedName)
      setBaseline(JSON.stringify({
        name: savedName,
        description,
        status: savedStatus,
        nodes,
        edges,
      }))
      setSaveMessage(
        savedStatus === 'active'
          ? 'Workflow activated and saved.'
          : errors.length > 0
            ? 'Workflow saved as Draft. Fix validation issues before activating.'
            : 'Workflow saved.',
      )
    } catch (error) {
      setSaveError(error.message || 'Could not save this workflow.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="workflow-editor-page">
      <header className="workflow-editor-header">
        <div className="workflow-editor-title">
          <Link className="workflow-editor-back" to="/workflows">← Workflows</Link>
          <label>
            <input
              aria-label="Workflow name"
              onChange={(event) => setWorkflowName(event.target.value)}
              value={workflowName}
            />
          </label>
        </div>
        <div className="workflow-editor-header-actions">
          <span className={`workflow-editor-status workflow-editor-status-${status}`}>
            {status}
          </span>
          {unsavedChanges && <span className="workflow-editor-unsaved">Unsaved changes</span>}
          <button onClick={() => saveWorkflow()} type="button" disabled={saving}>
            {saving ? 'Saving…' : 'Save'}
          </button>
          <button
            className="workflow-editor-activate"
            onClick={() => saveWorkflow('active', true)}
            type="button"
            disabled={saving}
          >
            Activate
          </button>
        </div>
      </header>

      {(saveError || saveMessage) && (
        <div className="workflow-editor-feedback">
          {saveError && <p role="alert">{saveError}</p>}
          {saveMessage && <p role="status">{saveMessage}</p>}
        </div>
      )}
      {validationErrors.length > 0 && (
        <section aria-label="Workflow validation" className="workflow-editor-validation">
          <strong>Review this workflow</strong>
          <ul>
            {validationErrors.map((error) => <li key={error}>{error}</li>)}
          </ul>
        </section>
      )}

      <div className="workflow-editor-notice">
        Workflows execute through the background worker. Enable server-side scheduling below or use manual and webhook triggers.
      </div>

      <WorkflowSchedulePanel workflowId={workflowId} />

      <div className="workflow-editor-layout">
        <NodeToolbar hasTrigger={hasTrigger} onAdd={addNode} />
        <WorkflowCanvas
          edges={edges}
          nodes={nodes}
          onConnect={setEdges}
          onEdgesChange={onEdgesChange}
          onNodeClick={(_, node) => setSelectedNodeId(node.id)}
          onNodesChange={updateNodes}
          onNodesDelete={(deletedNodes) => {
            const deletedIds = new Set(deletedNodes.map((node) => node.id))
            if (deletedIds.has(selectedNodeId)) setSelectedNodeId(null)
            setEdges((currentEdges) =>
              currentEdges.filter(
                (edge) => !deletedIds.has(edge.source) && !deletedIds.has(edge.target),
              ),
            )
          }}
          onPaneClick={() => setSelectedNodeId(null)}
          onSelectionChange={({ nodes: selectedNodes }) =>
            setSelectedNodeId(selectedNodes[0]?.id || null)
          }
          validateConnection={validateConnection}
        />
        <NodeConfigPanel
          node={selectedNode}
          workflowId={workflowId}
          onChange={updateNode}
          onDelete={deleteNode}
        />
      </div>
    </div>
  )
}

export default WorkflowEditor
