function JsonViewer({ value, emptyText = 'No data' }) {
  let formatted = emptyText
  if (value !== null && value !== undefined) {
    try {
      formatted =
        typeof value === 'string'
          ? value
          : JSON.stringify(value, null, 2)
    } catch {
      formatted = 'Unable to display this value.'
    }
  }

  return (
    <pre className="execution-json" tabIndex={0}>
      {formatted}
    </pre>
  )
}

export default JsonViewer
