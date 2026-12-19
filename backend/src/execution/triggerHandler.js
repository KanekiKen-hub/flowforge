import { createHttpError } from '../utils/httpError.js'

export function validateTriggerInput(node, input) {
  if (input !== undefined && (input === null || typeof input !== 'object' || Array.isArray(input))) {
    throw createHttpError(400, 'Trigger input must be a JSON object.')
  }

  if (node.type !== 'trigger') {
    throw createHttpError(400, 'Workflow does not contain a valid trigger node.')
  }

  return input ?? {}
}
