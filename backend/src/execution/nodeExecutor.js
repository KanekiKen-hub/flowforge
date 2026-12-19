import { createHttpError } from '../utils/httpError.js'
import { evaluateCondition } from './conditionEvaluator.js'

export function executeNode(node, input) {
  if (node.type === 'trigger') {
    return { output: input, branch: null }
  }

  if (node.type === 'condition') {
    const config =
      node.config && typeof node.config === 'object' && !Array.isArray(node.config)
        ? node.config
        : {}
    const passed = evaluateCondition(config, input)
    return { output: input, branch: passed ? 'true' : 'false' }
  }

  if (node.type === 'action') {
    const config =
      node.config && typeof node.config === 'object' && !Array.isArray(node.config)
        ? node.config
        : {}
    const actionType =
      typeof config.actionType === 'string' ? config.actionType : 'unknown'
    throw createHttpError(
      422,
      `Unsupported action node: ${actionType}. No external integration is configured.`,
    )
  }

  throw createHttpError(400, `Unsupported node type: ${node.type}.`)
}
