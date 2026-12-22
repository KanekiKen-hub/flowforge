export function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function validateOptionalText(value, fieldName, maxLength = 191) {
  if (value === undefined) return undefined
  if (typeof value !== 'string') {
    throw new Error(fieldName)
  }
  if (value.length > maxLength) {
    throw new Error(fieldName)
  }
  return value
}
