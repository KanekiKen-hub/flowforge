function WorkflowDetails({
  description,
  name,
  nameError,
  onDescriptionChange,
  onNameChange,
}) {
  return (
    <section className="builder-panel" aria-labelledby="workflow-details-title">
      <div className="builder-panel-heading">
        <div>
          <h3 id="workflow-details-title">Workflow details</h3>
          <p>Give this automation a name and a short description.</p>
        </div>
      </div>
      <div className="builder-details-fields">
        <div className="builder-field">
          <label htmlFor="workflow-name">
            Workflow name <span className="builder-required">*</span>
          </label>
          <input
            aria-describedby={nameError ? 'workflow-name-error' : undefined}
            aria-invalid={Boolean(nameError)}
            autoComplete="off"
            id="workflow-name"
            maxLength={100}
            onChange={(event) => onNameChange(event.target.value)}
            placeholder="e.g. Welcome new customers"
            required
            type="text"
            value={name}
          />
          {nameError && (
            <span className="builder-field-error" id="workflow-name-error">
              {nameError}
            </span>
          )}
        </div>
        <div className="builder-field">
          <label htmlFor="workflow-description">Description</label>
          <textarea
            id="workflow-description"
            maxLength={240}
            onChange={(event) => onDescriptionChange(event.target.value)}
            placeholder="What should this workflow help you automate?"
            rows={3}
            value={description}
          />
          <span className="builder-field-hint">
            Optional · {description.length}/240 characters
          </span>
        </div>
      </div>
    </section>
  )
}

export default WorkflowDetails
