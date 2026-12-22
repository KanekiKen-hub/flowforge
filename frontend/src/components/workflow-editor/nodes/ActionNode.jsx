import { Handle, Position } from '@xyflow/react'

function ActionNode({ data }) {
  return (
    <article className="flow-node flow-node-action">
      <Handle id="input" position={Position.Top} type="target" />
      <div className="flow-node-heading">
        <span className="flow-node-icon" aria-hidden="true">↗</span>
        <span>Action</span>
      </div>
      <strong>{data.name || 'Choose an action'}</strong>
      <span className="flow-node-caption">Configuration only</span>
      <Handle id="output" position={Position.Bottom} type="source" />
    </article>
  )
}

export default ActionNode
