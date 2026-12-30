import { createHttpError } from '../utils/httpError.js'
import { evaluateCondition } from './conditionEvaluator.js'
import { executeHttpRequest } from './httpRequestExecutor.js'
import { executeTransformations } from './transformationEngine.js'

export async function executeNode(node, input, context = {}, dependencies = {}) {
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
    const storedConfig =
      node.config && typeof node.config === 'object' && !Array.isArray(node.config)
        ? node.config
        : {}
    const nestedConfiguration =
      storedConfig.configuration &&
      typeof storedConfig.configuration === 'object' &&
      !Array.isArray(storedConfig.configuration)
        ? storedConfig.configuration
        : null
    const config = nestedConfiguration
      ? {
          ...nestedConfiguration,
          actionType: storedConfig.actionType || nestedConfiguration.actionType,
        }
      : storedConfig
    const actionType =
      typeof config.actionType === 'string' ? config.actionType : 'unknown'
    if (actionType === 'http-request') {
    if (config.authentication !== undefined &&
      config.authentication?.mode !== 'none' &&
      config.authentication?.mode !== 'credential') {
      throw createHttpError(422, 'HTTP Request credential configuration is invalid.')
    }
      let credential
      if (config.authentication?.mode === 'credential') {
        if (typeof dependencies.resolveCredential !== 'function') {
          throw createHttpError(422, 'HTTP Request credential resolution is unavailable.')
        }
        credential = await dependencies.resolveCredential(config.authentication)
      }
      return {
        output: await executeHttpRequest(
          config,
          context,
          {
            ...dependencies.httpRequestExecutor,
            credential,
          },
        ),
        branch: null,
      }
    }
    if (actionType === 'transform') {
      const operations =
        Array.isArray(config.operations) ? config.operations : []
      return {
        output: executeTransformations(input, operations, context),
        branch: null,
      }
    }
    throw createHttpError(
      422,
      `Unsupported action node: ${actionType}. No external integration is configured.`,
    )
  }

  throw createHttpError(400, `Unsupported node type: ${node.type}.`)
}
