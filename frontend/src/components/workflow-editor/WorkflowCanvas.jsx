import { useCallback, useEffect, useRef } from 'react'
import {
  addEdge,
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import ActionNode from './nodes/ActionNode.jsx'
import ConditionNode from './nodes/ConditionNode.jsx'
import TriggerNode from './nodes/TriggerNode.jsx'

const nodeTypes = {
  trigger: TriggerNode,
  condition: ConditionNode,
  action: ActionNode,
}

function WorkflowCanvas({
  edges,
  nodes,
  onConnect,
  onEdgesChange,
  onNodeClick,
  onNodesChange,
  onNodesDelete,
  onPaneClick,
  onSelectionChange,
  validateConnection,
}) {
  const flowInstance = useRef(null)

  const handleConnect = useCallback(
    (connection) => onConnect((currentEdges) => addEdge(connection, currentEdges)),
    [onConnect],
  )

  useEffect(() => {
    flowInstance.current?.fitView({ padding: 0.2 })
  }, [nodes.length])

  return (
    <section aria-label="Workflow canvas" className="workflow-editor-canvas">
      <ReactFlow
        deleteKeyCode={['Backspace', 'Delete']}
        edges={edges}
        fitView
        isValidConnection={validateConnection}
        nodeTypes={nodeTypes}
        nodes={nodes}
        onInit={(instance) => {
          flowInstance.current = instance
        }}
        onConnect={handleConnect}
        onEdgesChange={onEdgesChange}
        onNodeClick={onNodeClick}
        onNodesChange={onNodesChange}
        onNodesDelete={onNodesDelete}
        onPaneClick={onPaneClick}
        onSelectionChange={onSelectionChange}
        panOnDrag
        selectionOnDrag={false}
      >
        <Background color="#d9dce6" gap={20} size={1} variant={BackgroundVariant.Dots} />
        <Controls />
        <MiniMap
          maskColor="rgba(247, 248, 251, 0.72)"
          nodeColor={(node) => {
            if (node.type === 'trigger') return '#6a5be8'
            if (node.type === 'condition') return '#d18b32'
            return '#239b78'
          }}
          pannable
          zoomable
        />
      </ReactFlow>
    </section>
  )
}

export default WorkflowCanvas
