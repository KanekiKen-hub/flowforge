import { Handle, Position } from '@xyflow/react'

function ConditionNode({ data }) {
  const field = (data.field || 'field').replaceAll('_', ' ')
  const operator = (data.operator || 'equals').replaceAll('-', ' ')
  const value = data.value || 'value'

  return (
    <article className="flow-node flow-node-condition">
      <Handle id="input" position={Position.Top} type="target" />
      <div className="flow-node-heading">
        <span className="flow-node-icon" aria-hidden="true">◇</span>
        <span>Condition</span>
      </div>
      <strong>{`${field} ${operator} ${value}`}</strong>
      <div className="flow-node-branches">
        <span>True</span>
        <span>False</span>
      </div>
      <Handle
        className="flow-node-handle-true"
        id="true"
        position={Position.Bottom}
        style={{ left: '28%' }}
        type="source"
      />
      <Handle
        className="flow-node-handle-false"
        id="false"
        position={Position.Bottom}
        style={{ left: '72%' }}
        type="source"
      />
    </article>
  )
}

export default ConditionNode
