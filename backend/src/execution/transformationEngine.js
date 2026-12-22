import { createHttpError } from '../utils/httpError.js'
import { resolveDynamicValue } from './dynamicResolver.js'

const MAX_STEPS = 100
const MAX_ARRAY_ITEMS = 10_000
const DANGEROUS_SEGMENTS = new Set(['__proto__', 'constructor', 'prototype'])

export function validateJsonPath(path, { allowRoot = false } = {}) {
  if (typeof path !== 'string') {
    throw createHttpError(400, 'Transformation JSON path must be a string.')
  }
  const trimmed = path.trim()
  if (!trimmed) {
    if (allowRoot) return []
    throw createHttpError(400, 'Transformation JSON path is required.')
  }
  if (trimmed === '$' && allowRoot) return []
  const segments = trimmed.replace(/^\$\.?/, '').split('.')
  if (segments.some((segment) =>
    !segment || DANGEROUS_SEGMENTS.has(segment) || /[^A-Za-z0-9_-]/.test(segment),
  )) {
    throw createHttpError(400, 'Transformation JSON path contains an invalid segment.')
  }
  return segments
}

function getBySegments(source, segments) {
  let value = source
  for (const segment of segments) {
    if (value === null || typeof value !== 'object' ||
      !Object.prototype.hasOwnProperty.call(value, segment)) {
      return undefined
    }
    value = value[segment]
  }
  return value
}

function setBySegments(target, segments, value) {
  if (segments.length === 0) {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      throw createHttpError(400, 'Root Set Field value must be a JSON object.')
    }
    return value
  }

  let current = target
  for (let index = 0; index < segments.length - 1; index += 1) {
    const segment = segments[index]
    if (current[segment] === null ||
      typeof current[segment] !== 'object' ||
      Array.isArray(current[segment])) {
      current[segment] = {}
    }
    current = current[segment]
  }
  current[segments[segments.length - 1]] = value
  return target
}

function removeBySegments(target, segments) {
  if (segments.length === 0) return {}
  let current = target
  for (let index = 0; index < segments.length - 1; index += 1) {
    const segment = segments[index]
    if (current[segment] === null ||
      typeof current[segment] !== 'object' ||
      !Object.prototype.hasOwnProperty.call(current, segment)) {
      return target
    }
    current = current[segment]
  }
  const finalSegment = segments[segments.length - 1]
  if (Object.prototype.hasOwnProperty.call(current, finalSegment)) {
    delete current[finalSegment]
  }
  return target
}

function cloneJson(value) {
  if (value === undefined) return {}
  return JSON.parse(JSON.stringify(value))
}

function compareValue(actual, operator, expected) {
  switch (operator) {
    case 'equals':
      return actual === expected || (
        typeof actual === 'number' &&
        typeof expected === 'string' &&
        Number.isFinite(actual) &&
        String(actual) === expected
      )
    case 'not-equals':
      return !compareValue(actual, 'equals', expected)
    case 'greater-than':
      return Number(actual) > Number(expected)
    case 'less-than':
      return Number(actual) < Number(expected)
    case 'contains':
      return typeof actual === 'string' && typeof expected === 'string'
        ? actual.includes(expected)
        : Array.isArray(actual) && actual.includes(expected)
    case 'starts-with':
      return typeof actual === 'string' && typeof expected === 'string'
        ? actual.startsWith(expected)
        : false
    case 'ends-with':
      return typeof actual === 'string' && typeof expected === 'string'
        ? actual.endsWith(expected)
        : false
    default:
      throw createHttpError(400, 'Transformation comparison operator is invalid.')
  }
}

function resolveOperationValue(value, context) {
  if (typeof value === 'string' && value.includes('{{')) {
    return resolveDynamicValue(value, context)
  }
  return resolveDynamicValue(value, context)
}

function executeOperation(input, operation, context) {
  if (!operation || typeof operation !== 'object' ||
    Array.isArray(operation) ||
    typeof operation.type !== 'string') {
    throw createHttpError(400, 'Transformation operation is invalid.')
  }

  switch (operation.type) {
    case 'set-field': {
      const segments = validateJsonPath(operation.path)
      const value = resolveOperationValue(operation.value, context)
      return setBySegments(input, segments, value)
    }

    case 'rename-field': {
      const from = validateJsonPath(operation.from)
      const to = validateJsonPath(operation.to)
      if (from.length === 0 || to.length === 0) {
        throw createHttpError(400, 'Rename Field paths must not be the root.')
      }
      const value = getBySegments(input, from)
      if (value === undefined) {
        throw createHttpError(400, `Rename Field source was not found: ${operation.from}`)
      }
      removeBySegments(input, from)
      return setBySegments(input, to, value)
    }

    case 'remove-field': {
      const segments = validateJsonPath(operation.path)
      return removeBySegments(input, segments)
    }

    case 'copy-field': {
      const from = validateJsonPath(operation.from)
      const to = validateJsonPath(operation.to)
      const value = getBySegments(input, from)
      if (value === undefined) {
        throw createHttpError(400, `Copy Field source was not found: ${operation.from}`)
      }
      return setBySegments(input, to, cloneJson(value))
    }

    case 'concatenate': {
      if (!Array.isArray(operation.values) || operation.values.length === 0 ||
        operation.values.length > 100) {
        throw createHttpError(400, 'Concatenate requires between 1 and 100 values.')
      }
      const separator =
        typeof operation.separator === 'string' ? operation.separator : ''
      const values = operation.values.map((value) =>
        resolveOperationValue(value, context),
      )
      const stringValue = values.map((value) => String(value ?? '')).join(separator)
      if (operation.path) {
        return setBySegments(
          input,
          validateJsonPath(operation.path),
          stringValue,
        )
      }
      return stringValue
    }

    case 'arithmetic': {
      const operationName = operation.operation
      if (!['add', 'subtract', 'multiply', 'divide'].includes(operationName)) {
        throw createHttpError(400, 'Arithmetic operation is invalid.')
      }
      const left = resolveOperationValue(operation.left, context)
      const right = resolveOperationValue(operation.right, context)
      if (typeof left !== 'number' || !Number.isFinite(left) ||
        typeof right !== 'number' || !Number.isFinite(right)) {
        throw createHttpError(400, 'Arithmetic operands must be finite numbers.')
      }
      let result
      if (operationName === 'add') result = left + right
      if (operationName === 'subtract') result = left - right
      if (operationName === 'multiply') result = left * right
      if (operationName === 'divide') {
        if (right === 0) throw createHttpError(400, 'Division by zero is not allowed.')
        result = left / right
      }
      if (operation.path) {
        return setBySegments(
          input,
          validateJsonPath(operation.path),
          result,
        )
      }
      return result
    }

    case 'string-operation': {
      const operationName = operation.operation
      if (!['uppercase', 'lowercase', 'trim', 'replace', 'substring'].includes(operationName)) {
        throw createHttpError(400, 'String operation is invalid.')
      }
      const source = resolveOperationValue(operation.value, context)
      if (typeof source !== 'string') {
        throw createHttpError(400, 'String operation input must be a string.')
      }
      let result
      if (operationName === 'uppercase') result = source.toUpperCase()
      if (operationName === 'lowercase') result = source.toLowerCase()
      if (operationName === 'trim') result = source.trim()
      if (operationName === 'replace') {
        if (typeof operation.find !== 'string') {
          throw createHttpError(400, 'Replace operation requires a find value.')
        }
        const replacement =
          resolveOperationValue(operation.replacement ?? '', context)
        result = source.replaceAll(operation.find, String(replacement))
      }
      if (operationName === 'substring') {
        const start = Number(operation.start)
        const end = operation.end === undefined ? undefined : Number(operation.end)
        if (!Number.isInteger(start) ||
          (end !== undefined && !Number.isInteger(end))) {
          throw createHttpError(400, 'Substring indexes must be integers.')
        }
        result = source.substring(start, end)
      }
      if (operation.path) {
        return setBySegments(
          input,
          validateJsonPath(operation.path),
          result,
        )
      }
      return result
    }

    case 'array-operation': {
      let sourceArray
      if (operation.source) {
        sourceArray = resolveOperationValue(operation.source, context)
        if (!Array.isArray(sourceArray)) {
          throw createHttpError(400, 'Array operation source must be an array.')
        }
      } else {
        sourceArray = input
      }
      if (!Array.isArray(sourceArray)) {
        throw createHttpError(400, 'Array operation requires an array input.')
      }
      if (sourceArray.length > MAX_ARRAY_ITEMS) {
        throw createHttpError(400, 'Array operation input exceeds the item limit.')
      }

      const operationName = operation.operation
      let result
      if (operationName === 'filter') {
        const field = operation.field
        const operator = operation.operator
        const expected = resolveOperationValue(operation.value, context)
        result = sourceArray.filter((item) => {
          const actual =
            typeof field === 'string' && field
              ? getBySegments(item, validateJsonPath(field))
              : item
          return compareValue(actual, operator, expected)
        })
      } else if (operationName === 'map') {
        if (typeof operation.field !== 'string' || !operation.field) {
          throw createHttpError(400, 'Map operation requires a field path.')
        }
        result = sourceArray.map((item) =>
          getBySegments(item, validateJsonPath(operation.field)),
        )
      } else if (operationName === 'first') {
        result = sourceArray[0] ?? null
      } else if (operationName === 'last') {
        result = sourceArray.length > 0 ? sourceArray[sourceArray.length - 1] : null
      } else if (operationName === 'count') {
        result = sourceArray.length
      } else {
        throw createHttpError(400, 'Array operation is invalid.')
      }

      if (operation.path) {
        return setBySegments(
          cloneJson(input),
          validateJsonPath(operation.path),
          result,
        )
      }
      return result
    }

    case 'build-object': {
      if (!operation.fields || typeof operation.fields !== 'object' ||
        Array.isArray(operation.fields)) {
        throw createHttpError(400, 'Build Object requires a fields object.')
      }
      const result = {}
      for (const [key, value] of Object.entries(operation.fields)) {
        validateJsonPath(key, { allowRoot: false })
        if (DANGEROUS_SEGMENTS.has(key)) {
          throw createHttpError(400, 'Build Object contains a dangerous property.')
        }
        setBySegments(result, validateJsonPath(key), resolveOperationValue(value, context))
      }
      if (operation.path) {
        return setBySegments(input, validateJsonPath(operation.path), result)
      }
      return result
    }

    case 'conditional-value': {
      if (!operation.condition || typeof operation.condition !== 'object') {
        throw createHttpError(400, 'Conditional Value requires a condition.')
      }
      const actual =
        resolveOperationValue(operation.condition.field, context)
      const expected =
        resolveOperationValue(operation.condition.value, context)
      const passed = compareValue(
        actual,
        operation.condition.operator,
        expected,
      )
      const result = resolveOperationValue(
        passed ? operation.trueValue : operation.falseValue,
        context,
      )
      if (operation.path) {
        return setBySegments(input, validateJsonPath(operation.path), result)
      }
      return result
    }

    default:
      throw createHttpError(400, `Unsupported transformation operation: ${operation.type}`)
  }
}

export function executeTransformations(initialInput, operations, context = {}) {
  if (!Array.isArray(operations)) {
    throw createHttpError(400, 'Transformation steps must be an array.')
  }
  if (operations.length > MAX_STEPS) {
    throw createHttpError(400, 'Transformation exceeds the operation limit.')
  }
  let result = cloneJson(initialInput)
  for (const operation of operations) {
    result = executeOperation(result, operation, {
      trigger: context.trigger ?? {},
      nodes: context.nodes ?? {},
    })
  }
  return result
}
