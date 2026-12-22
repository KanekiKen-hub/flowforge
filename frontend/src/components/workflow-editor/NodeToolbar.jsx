function NodeToolbar({ hasTrigger, onAdd }) {
  return (
    <aside aria-label="Add workflow nodes" className="workflow-editor-toolbar">
      <div className="workflow-editor-panel-heading">
        <h2>Add steps</h2>
        <p>Choose a step to add it to the canvas.</p>
      </div>
      <div className="workflow-editor-toolbar-items">
        <button
          aria-label="Add Trigger node"
          className="workflow-editor-add-node flow-node-trigger-option"
          disabled={hasTrigger}
          onClick={() => onAdd('trigger')}
          type="button"
        >
          <span aria-hidden="true">⚡</span>
          <span><strong>Trigger</strong><small>Starts the workflow</small></span>
        </button>
        <button
          aria-label="Add Condition node"
          className="workflow-editor-add-node flow-node-condition-option"
          onClick={() => onAdd('condition')}
          type="button"
        >
          <span aria-hidden="true">◇</span>
          <span><strong>Condition</strong><small>Branch on a rule</small></span>
        </button>
        <button
          aria-label="Add Action node"
          className="workflow-editor-add-node flow-node-action-option"
          onClick={() => onAdd('action')}
          type="button"
        >
          <span aria-hidden="true">↗</span>
          <span><strong>Action</strong><small>Perform a step</small></span>
        </button>
      </div>
      <p className="workflow-editor-local-hint">
        Nodes are visual configuration only; integrations do not run.
      </p>
    </aside>
  )
}

export default NodeToolbar
