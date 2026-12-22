import { Handle, Position } from '@xyflow/react'

function TriggerNode({ data }) {
  return (
    <article className="flow-node flow-node-trigger">
      <div className="flow-node-heading">
        <span className="flow-node-icon" aria-hidden="true">⚡</span>
        <span>Trigger</span>
      </div>
      <strong>{data.name || 'Choose a trigger'}</strong>
      <span className="flow-node-caption">Starts this workflow</span>
      <Handle id="output" position={Position.Bottom} type="source" />
    </article>
  )
}

export default TriggerNode
