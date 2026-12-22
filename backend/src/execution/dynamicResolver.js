import { createHttpError } from '../utils/httpError.js'

function getNestedValue(source, path) {
  if (!path) return undefined
  const segments = path.split('.')
  let value = source
  for (const segment of segments) {
    if (['__proto__', 'constructor', 'prototype'].includes(segment)) {
      return undefined
    }
    if (value === null || value === undefined ||
      (typeof value !== 'object' && typeof value !== 'function')) {
      return undefined
    }
    value = value[segment]
  }
  return value
}

export function resolveDynamicValue(value, context) {
  if (typeof value === 'string') {
    const entireMatch = value.match(/^{{\s*([A-Za-z0-9_.-]+)\s*}}$/)
    if (entireMatch) {
      const resolved = resolveReference(entireMatch[1], context)
      if (resolved === undefined) {
        throw createHttpError(400, `Missing variable reference: ${entireMatch[1]}`)
      }
      return resolved
    }

    return value.replace(/{{\s*([A-Za-z0-9_.-]+)\s*}}/g, (_match, reference) => {
      const resolved = resolveReference(reference, context)
      if (resolved === undefined) {
        throw createHttpError(400, `Missing variable reference: ${reference}`)
      }
      if (typeof resolved === 'object') {
        return JSON.stringify(resolved)
      }
      return String(resolved)
    })
  }

  if (Array.isArray(value)) {
    return value.map((item) => resolveDynamicValue(item, context))
  }
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) =>
        [key, resolveDynamicValue(item, context)],
      ),
    )
  }
  return value
}

function resolveReference(reference, context) {
  if (!reference || /[^A-Za-z0-9_.-]/.test(reference)) return undefined

  if (reference.startsWith('trigger.')) {
    return getNestedValue(context.trigger, reference.slice('trigger.'.length))
  }

  if (reference.startsWith('nodes.')) {
    const remainder = reference.slice('nodes.'.length)
    const separator = remainder.indexOf('.')
    if (separator < 0) return undefined
    return getNestedValue(
      context.nodes?.[remainder.slice(0, separator)],
      remainder.slice(separator + 1),
    )
  }

  const separator = reference.indexOf('.')
  if (separator > 0) {
    const nodeId = reference.slice(0, separator)
    return getNestedValue(
      context.nodes?.[nodeId],
      reference.slice(separator + 1),
    )
  }

  return getNestedValue(context.nodes, reference)
}
