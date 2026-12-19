function getValue(source, field) {
  if (!field) return undefined
  const segments = field.split('.')
  let value = source
  for (const segment of segments) {
    if (value === null || value === undefined || typeof value !== 'object') {
      return undefined
    }
    value = value[segment]
  }
  return value
}

export function evaluateCondition(config, input) {
  const field = typeof config.field === 'string' ? config.field : ''
  const operator = typeof config.operator === 'string'
    ? config.operator
    : 'equals'
  const expected = config.value
  const actual = getValue(input, field)

  switch (operator) {
    case 'equals':
      return String(actual ?? '') === String(expected ?? '')
    case 'not-equals':
      return String(actual ?? '') !== String(expected ?? '')
    case 'greater-than':
      return Number(actual) > Number(expected)
    case 'less-than':
      return Number(actual) < Number(expected)
    case 'contains':
      return String(actual ?? '').includes(String(expected ?? ''))
    default:
      return false
  }
}
