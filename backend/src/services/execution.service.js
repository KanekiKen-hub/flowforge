import { prisma } from '../config/prisma.js'
import { env } from '../config/env.js'
import { createHttpError } from '../utils/httpError.js'
import { ExecutionStatus } from '../execution/executionStatus.js'
import { createExecutionLogger } from '../execution/executionLogger.js'
import { validateTriggerInput } from '../execution/triggerHandler.js'
import { executeNode } from '../execution/nodeExecutor.js'
import { resolveCredentialForHttpRequest } from './credential.service.js'
import {
  registerExecutionController,
  unregisterExecutionController,
  cancelActiveExecution,
} from '../execution/executionController.js'
import {
  OutboxEventStatus,
  OutboxEventType,
} from '../queue/outboxConstants.js'
import {
  publishExecutionCancellation,
  subscribeExecutionCancellation,
} from '../queue/cancellationBus.js'

function validateGraph(nodes, edges) {
  if (nodes.length === 0) {
    throw createHttpError(400, 'Workflow contains no nodes.')
  }

  const nodeById = new Map(nodes.map((node) => [node.id, node]))
  const triggerNodes = nodes.filter((node) => node.type === 'trigger')
  if (triggerNodes.length !== 1) {
    throw createHttpError(400, 'Workflow must contain exactly one trigger node.')
  }

  for (const edge of edges) {
    if (!nodeById.has(edge.sourceNodeId) || !nodeById.has(edge.targetNodeId)) {
      throw createHttpError(400, 'Workflow contains a broken node connection.')
    }
  }

  const adjacency = new Map(nodes.map((node) => [node.id, []]))
  for (const edge of edges) {
    adjacency.get(edge.sourceNodeId).push(edge)
  }

  const visitState = new Map(nodes.map((node) => [node.id, 0]))
  function visit(nodeId) {
    visitState.set(nodeId, 1)
    for (const edge of adjacency.get(nodeId) ?? []) {
      const state = visitState.get(edge.targetNodeId)
      if (state === 1) {
        throw createHttpError(400, 'Workflow graph contains a cycle.')
      }
      if (state === 0) visit(edge.targetNodeId)
    }
    visitState.set(nodeId, 2)
  }
  visit(triggerNodes[0].id)

  const reachable = new Set([triggerNodes[0].id])
  const queue = [triggerNodes[0].id]
  while (queue.length > 0) {
    const nodeId = queue.shift()
    for (const edge of adjacency.get(nodeId) ?? []) {
      if (!reachable.has(edge.targetNodeId)) {
        reachable.add(edge.targetNodeId)
        queue.push(edge.targetNodeId)
      }
    }
  }

  for (const node of nodes) {
    if (!reachable.has(node.id)) {
      throw createHttpError(400, 'Workflow graph contains unreachable nodes.')
    }
  }

  return { trigger: triggerNodes[0], nodeById, adjacency }
}

function serializeExecution(execution, includeDetails = false) {
  const summary = {
    id: execution.id,
    workflowId: execution.workflowId,
    status: execution.status,
    errorMessage: execution.errorMessage,
    startedAt: execution.startedAt,
    completedAt: execution.completedAt,
    createdAt: execution.createdAt,
  }
  if (!includeDetails) return summary
  return {
    ...summary,
    input: execution.input ?? {},
    output: execution.output ?? null,
    error: execution.error ?? null,
  }
}

export async function executeWorkflow(
  userId,
  workflowId,
  input = {},
  idempotencyKey,
  options = {},
) {
  if (input !== undefined && input !== null &&
    (typeof input !== 'object' || Array.isArray(input))) {
    throw createHttpError(400, 'Trigger input must be a JSON object.')
  }
  const executionInput =
    input !== null && typeof input === 'object' && !Array.isArray(input)
      ? input
      : {}
  const workflow = await prisma.workflow.findFirst({
    where: { id: workflowId, userId },
    include: { nodes: true, edges: true },
  })
  if (!workflow) {
    throw createHttpError(404, 'Workflow not found.')
  }
  if (!options.executionId && workflow.status !== 'active') {
    throw createHttpError(409, 'Only active workflows can be executed.')
  }

  if (idempotencyKey !== undefined &&
    (typeof idempotencyKey !== 'string' ||
      idempotencyKey.trim().length < 8 ||
      idempotencyKey.trim().length > 128)) {
    throw createHttpError(400, 'Idempotency key must be between 8 and 128 characters.')
  }

  const normalizedKey = idempotencyKey?.trim()
  if (normalizedKey && !options.executionId) {
    await prisma.executionIdempotency.deleteMany({
      where: { expiresAt: { lt: new Date() } },
    })
    const existing = await prisma.executionIdempotency.findUnique({
      where: {
        userId_workflowId_key: {
          userId,
          workflowId,
          key: normalizedKey,
        },
      },
      include: { execution: true },
    })
    if (existing && existing.expiresAt >= new Date()) {
      return {
        execution: serializeExecution(existing.execution, true),
        result: {
          status: existing.execution.status,
          output: existing.execution.output ?? null,
          nodeResults: {},
          nodes: [],
          logs: [],
          reused: true,
        },
      }
    }
  }

  let execution
  if (options.executionId) {
    execution = await prisma.execution.findFirst({
      where: {
        id: options.executionId,
        workflowId: workflow.id,
        workflow: { userId },
      },
    })
    if (!execution) {
      throw createHttpError(404, 'Execution not found.')
    }
    const terminalStatuses = [
      ExecutionStatus.SUCCESS,
      ExecutionStatus.FAILED,
      ExecutionStatus.CANCELLED,
    ]
    if (terminalStatuses.includes(execution.status) ||
      (execution.status === ExecutionStatus.RUNNING && !options.alreadyClaimed)) {
      return {
        execution: serializeExecution(execution, true),
        result: {
          status: execution.status,
          output: execution.output ?? null,
          nodeResults: {},
          nodes: [],
          logs: [],
          reused: true,
        },
      }
    }
    if (!options.alreadyClaimed) {
      const claimed = await prisma.execution.updateMany({
        where: { id: execution.id, status: ExecutionStatus.PENDING },
        data: { status: ExecutionStatus.RUNNING, startedAt: new Date() },
      })
      if (claimed.count === 0) {
        const latest = await prisma.execution.findUnique({
          where: { id: execution.id },
        })
        return {
          execution: serializeExecution(latest || execution, true),
          result: {
            status: latest?.status || execution.status,
            output: latest?.output ?? null,
            nodeResults: {},
            nodes: [],
            logs: [],
            reused: true,
          },
        }
      }
    }
  } else {
    execution = await prisma.execution.create({
      data: {
        workflowId: workflow.id,
        status: ExecutionStatus.PENDING,
        input: executionInput,
      },
    })
  }

  if (normalizedKey && !options.executionId) {
    await prisma.executionIdempotency.create({
      data: {
        userId,
        workflowId,
        key: normalizedKey,
        executionId: execution.id,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
    })
  }

  const logger = createExecutionLogger(prisma, execution.id)
  const controller = registerExecutionController(execution.id)
  const cancellationSubscription = options.executionId
    ? subscribeExecutionCancellation(
        execution.id,
        () => controller.abort(),
        async () => {
          const persisted = await prisma.execution.findUnique({
            where: { id: execution.id },
            select: { status: true },
          })
          return persisted?.status === ExecutionStatus.CANCELLED
        },
        {
          useRedis:
            options.useRedis ?? env.nodeEnvironment !== 'test',
        },
      )
    : null
  const overallDeadline = Date.now() + (workflow.triggerConfig?.executionTimeoutMs
    ? Math.min(Math.max(Number(workflow.triggerConfig.executionTimeoutMs), 1000), 300000)
    : 300000)
  let failedNodeId = null

  try {
    if (options.executionId) {
      if (await cancellationSubscription.checkNow() || controller.signal.aborted) {
        throw Object.assign(new Error('Execution was cancelled.'), {
          statusCode: 499,
        })
      }
      if (workflow.status !== 'active') {
        throw createHttpError(409, 'Only active workflows can be executed.')
      }
    } else {
      await logger.log('Execution created')
      await prisma.execution.updateMany({
        where: { id: execution.id, status: ExecutionStatus.PENDING },
        data: { status: ExecutionStatus.RUNNING },
      })
    }
    await logger.log('Execution started')

    const graph = validateGraph(workflow.nodes, workflow.edges)
    const triggerInput = validateTriggerInput(graph.trigger, input)

    const nodeResults = {}
    let currentOutput = triggerInput
    const executionContext = {
      trigger: triggerInput,
      nodes: {},
    }
    let currentNodeId = graph.trigger.id
    const visited = new Set()
    const resultNodes = []

    while (currentNodeId) {
      if (controller.signal.aborted) {
        throw Object.assign(new Error('Execution was cancelled.'), {
          statusCode: 499,
        })
      }
      if (Date.now() >= overallDeadline) {
        throw Object.assign(new Error('Execution timed out.'), {
          statusCode: 504,
        })
      }
      if (visited.has(currentNodeId)) {
        throw createHttpError(400, 'Workflow execution encountered a cycle.')
      }
      visited.add(currentNodeId)

      const node = graph.nodeById.get(currentNodeId)
      failedNodeId = node.id
      const nodeStartedAt = new Date()
      await prisma.executionNode.upsert({
        where: {
          executionId_nodeId: {
            executionId: execution.id,
            nodeId: node.id,
          },
        },
        create: {
          executionId: execution.id,
          nodeId: node.id,
          nodeType: node.type,
          status: 'RUNNING',
          startedAt: nodeStartedAt,
        },
        update: {
          nodeType: node.type,
          status: 'RUNNING',
          startedAt: nodeStartedAt,
          completedAt: null,
          durationMs: null,
          error: null,
        },
      })
      await logger.log(`Node ${node.id} started`, {
        level: 'INFO',
        nodeId: node.id,
        metadata: { nodeType: node.type },
      })
      const nodeResult = await executeNode(
        node,
        currentOutput,
        executionContext,
        {
          httpRequestExecutor: {
            signal: controller.signal,
          },
          resolveCredential: (authentication) =>
            resolveCredentialForHttpRequest(userId, authentication),
        },
      )
      nodeResults[node.id] = nodeResult.output
      executionContext.nodes[node.id] = nodeResult.output
      currentOutput = nodeResult.output
      resultNodes.push({
        id: node.id,
        type: node.type,
        status: 'SUCCESS',
      })
      await logger.log(`Node ${node.id} completed`, {
        level: 'INFO',
        nodeId: node.id,
        metadata: {
          nodeType: node.type,
          branch: nodeResult.branch,
        },
      })
      const nodeCompletedAt = new Date()
      await prisma.executionNode.update({
        where: {
          executionId_nodeId: {
            executionId: execution.id,
            nodeId: node.id,
          },
        },
        data: {
          status: 'SUCCESS',
          completedAt: nodeCompletedAt,
          durationMs: nodeCompletedAt.getTime() - nodeStartedAt.getTime(),
        },
      })
      failedNodeId = null

      if (controller.signal.aborted) {
        throw Object.assign(new Error('Execution was cancelled.'), {
          statusCode: 499,
        })
      }

      const outgoing = graph.adjacency.get(currentNodeId) ?? []
      if (outgoing.length === 0) break

      let selectedEdges = outgoing
      if (node.type === 'condition') {
        selectedEdges = outgoing.filter((edge) => {
          if (!edge.sourceHandle) return false
          return edge.sourceHandle === nodeResult.branch
        })
      }

      if (selectedEdges.length === 0) break
      if (selectedEdges.length > 1) {
        throw createHttpError(
          400,
          'Workflow graph has ambiguous outgoing connections.',
        )
      }
      currentNodeId = selectedEdges[0].targetNodeId
    }

    if (controller.signal.aborted) {
      throw Object.assign(new Error('Execution was cancelled.'), {
        statusCode: 499,
      })
    }

    const completedAt = new Date()
    const finalized = await prisma.execution.updateMany({
      where: {
        id: execution.id,
        status: { in: [ExecutionStatus.PENDING, ExecutionStatus.RUNNING] },
      },
      data: {
        status: ExecutionStatus.SUCCESS,
        completedAt,
        errorMessage: null,
        output: currentOutput,
        error: null,
      },
    })
    if (finalized.count === 0) {
      const latest = await prisma.execution.findUnique({
        where: { id: execution.id },
      })
      if (latest?.status === ExecutionStatus.CANCELLED) {
        throw Object.assign(new Error('Execution was cancelled.'), {
          statusCode: 499,
        })
      }
      return {
        execution: serializeExecution(latest || execution, true),
        result: {
          status: latest?.status || ExecutionStatus.SUCCESS,
          output: latest?.output ?? currentOutput,
          nodeResults,
          nodes: resultNodes,
          logs: logger.toJSON(),
        },
      }
    }

    await logger.log('Execution completed', {
      level: 'INFO',
      metadata: { status: ExecutionStatus.SUCCESS },
    })
    const completed = await prisma.execution.findUnique({
      where: { id: execution.id },
    })

    return {
      execution: serializeExecution(completed, true),
      result: {
        status: ExecutionStatus.SUCCESS,
        output: currentOutput,
        nodeResults,
        nodes: resultNodes,
        logs: logger.toJSON(),
      },
    }
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message.slice(0, 191)
        : 'Workflow execution failed.'
    const persisted = await prisma.execution.findUnique({
      where: { id: execution.id },
      select: { status: true },
    })
    const cancelled =
      error?.statusCode === 499 ||
      controller.signal.aborted ||
      persisted?.status === ExecutionStatus.CANCELLED
    const timedOut = !cancelled && error?.statusCode === 504
    const finalStatus = cancelled
      ? ExecutionStatus.CANCELLED
      : ExecutionStatus.FAILED
    const finalError = timedOut
      ? { message: 'Execution timed out.' }
      : cancelled
        ? { message: 'Execution was cancelled.' }
        : { message }
    await logger.log(cancelled ? 'Execution cancelled' : 'Execution failed', {
      level: cancelled ? 'WARN' : 'ERROR',
      nodeId: failedNodeId,
      metadata: { status: finalStatus },
    })
    if (failedNodeId) {
      const node = await prisma.executionNode.findUnique({
        where: {
          executionId_nodeId: {
            executionId: execution.id,
            nodeId: failedNodeId,
          },
        },
      })
      if (node && ['PENDING', 'RUNNING', ...(cancelled ? ['CANCELLED'] : [])].includes(node.status)) {
        const completedAt = new Date()
        await prisma.executionNode.update({
          where: { id: node.id },
          data: {
            status: cancelled ? 'CANCELLED' : 'FAILED',
            completedAt: node.completedAt ?? completedAt,
            durationMs:
              node.durationMs ??
              (node.startedAt ? completedAt.getTime() - node.startedAt.getTime() : null),
            error: finalError,
          },
        })
      }
    }
    if (cancelled) {
      await prisma.executionNode.updateMany({
        where: {
          executionId: execution.id,
          status: { in: ['PENDING', 'RUNNING'] },
        },
        data: {
          status: 'CANCELLED',
          completedAt: new Date(),
          error: finalError,
        },
      })
    }
    await prisma.execution.updateMany({
      where: {
        id: execution.id,
        status: { in: [ExecutionStatus.PENDING, ExecutionStatus.RUNNING] },
      },
      data: {
        status: finalStatus,
        completedAt: new Date(),
        errorMessage: finalError.message,
        output: null,
        error: finalError,
      },
    })
    const failed = await prisma.execution.findUnique({
      where: { id: execution.id },
    })
    return {
      execution: serializeExecution(failed, true),
      result: {
        status: failed?.status || finalStatus,
        output: null,
        nodeResults: {},
        nodes: [],
        logs: logger.toJSON(),
        error: finalError.message,
      },
    }
  } finally {
    cancellationSubscription?.unsubscribe()
    unregisterExecutionController(execution.id)
  }
}

export async function cancelExecution(userId, executionId, options = {}) {
  const execution = await prisma.execution.findFirst({
    where: {
      id: executionId,
      workflow: { userId },
    },
  })
  if (!execution) {
    throw createHttpError(404, 'Execution not found.')
  }
  if (![ExecutionStatus.PENDING, ExecutionStatus.RUNNING].includes(execution.status)) {
    throw createHttpError(409, 'Only active executions can be cancelled.')
  }

  const completedAt = new Date()
  const cancelError = { message: 'Execution was cancelled.' }
  const updated = await prisma.$transaction(async (tx) => {
    const claimed = await tx.execution.updateMany({
      where: {
        id: execution.id,
        status: { in: [ExecutionStatus.PENDING, ExecutionStatus.RUNNING] },
      },
      data: {
        status: ExecutionStatus.CANCELLED,
        completedAt,
        errorMessage: cancelError.message,
        error: cancelError,
      },
    })
    if (claimed.count === 0) return null

    await tx.executionNode.updateMany({
      where: {
        executionId: execution.id,
        status: { in: ['PENDING', 'RUNNING'] },
      },
      data: {
        status: 'CANCELLED',
        completedAt,
        error: cancelError,
      },
    })
    await tx.outboxEvent.updateMany({
      where: {
        executionId: execution.id,
        status: { in: [OutboxEventStatus.PENDING, OutboxEventStatus.CLAIMED] },
      },
      data: {
        status: OutboxEventStatus.CANCELLED,
        processedAt: completedAt,
        claimedBy: null,
        claimedAt: null,
        claimExpiresAt: null,
      },
    })
    await tx.executionLog.create({
      data: {
        executionId: execution.id,
        level: 'WARN',
        message: 'Execution cancellation requested.',
        metadata: { status: ExecutionStatus.CANCELLED },
      },
    })
    return tx.execution.findUnique({ where: { id: execution.id } })
  })

  if (!updated) {
    throw createHttpError(409, 'Only active executions can be cancelled.')
  }

  cancelActiveExecution(execution.id)
  const useRedis = options.useRedis ?? env.nodeEnvironment !== 'test'
  if (useRedis) {
    try {
      await publishExecutionCancellation(execution.id)
    } catch {
      // MySQL state is authoritative; Redis is a best-effort fast signal.
    }
  }
  return serializeExecution(updated, true)
}

export async function createQueuedExecution(
  userId,
  workflowId,
  input = {},
  idempotencyKey,
  dependencies = {},
) {
  if ((input !== null && typeof input !== 'object') || Array.isArray(input)) {
    throw createHttpError(400, 'Trigger input must be a JSON object.')
  }
  if (idempotencyKey !== undefined &&
    (typeof idempotencyKey !== 'string' ||
      idempotencyKey.trim().length < 8 ||
      idempotencyKey.trim().length > 128)) {
    throw createHttpError(400, 'Idempotency key must be between 8 and 128 characters.')
  }

  const executionInput =
    input !== null && typeof input === 'object' && !Array.isArray(input)
      ? input
      : {}
  const workflow = await prisma.workflow.findFirst({
    where: { id: workflowId, userId },
  })
  if (!workflow) throw createHttpError(404, 'Workflow not found.')
  if (workflow.status !== 'active') {
    throw createHttpError(409, 'Only active workflows can be executed.')
  }

  const normalizedKey = idempotencyKey?.trim()
  if (normalizedKey) {
    await prisma.executionIdempotency.deleteMany({
      where: { expiresAt: { lt: new Date() } },
    })
    const existing = await prisma.executionIdempotency.findUnique({
      where: {
        userId_workflowId_key: {
          userId,
          workflowId,
          key: normalizedKey,
        },
      },
      include: { execution: true },
    })
    if (existing && existing.expiresAt >= new Date()) {
      return {
        execution: serializeExecution(existing.execution, true),
        reused: true,
      }
    }
  }

  let execution
  try {
    execution = await prisma.$transaction(async (tx) => {
      const created = await createExecutionWithOutbox(tx, {
        workflowId,
        userId,
        input: executionInput,
        idempotencyKey: normalizedKey,
      })
      if (typeof dependencies.afterOutboxTransactionSteps === 'function') {
        await dependencies.afterOutboxTransactionSteps(tx, created)
      }
      return created
    })
  } catch (error) {
    if (
      error?.code === 'P2002' &&
      normalizedKey &&
      String(error.meta?.target || '').includes('userId_workflowId_key')
    ) {
      const existing = await prisma.executionIdempotency.findUnique({
        where: {
          userId_workflowId_key: {
            userId,
            workflowId,
            key: normalizedKey,
          },
        },
        include: { execution: true },
      })
      if (existing) {
        return {
          execution: serializeExecution(existing.execution, true),
          reused: true,
        }
      }
    }
    throw error
  }

  return { execution: serializeExecution(execution, true), reused: false }
}

export async function createExecutionWithOutbox(
  tx,
  {
    workflowId,
    userId,
    input = {},
    availableAt = new Date(),
    idempotencyKey,
  },
) {
  const execution = await tx.execution.create({
    data: {
      workflowId,
      status: ExecutionStatus.PENDING,
      input,
    },
  })
  await tx.outboxEvent.create({
    data: {
      eventType: OutboxEventType.EXECUTION_CREATED,
      executionId: execution.id,
      payload: {
        executionId: execution.id,
        workflowId,
        userId,
      },
      status: OutboxEventStatus.PENDING,
      availableAt,
    },
  })
  if (idempotencyKey) {
    await tx.executionIdempotency.create({
      data: {
        userId,
        workflowId,
        key: idempotencyKey,
        executionId: execution.id,
        expiresAt: new Date(availableAt.getTime() + 24 * 60 * 60 * 1000),
      },
    })
  }
  return execution
}

/**
 * Atomically mark an active execution (and its active nodes) as FAILED.
 * Shared across outbox retry exhaustion, stalled worker recovery, and worker failure handlers.
 */
export async function failExecutionFromQueue(
  executionId,
  {
    allowedStatuses = [ExecutionStatus.PENDING, ExecutionStatus.RUNNING],
    message = 'Execution worker failed.',
    metadata = { status: ExecutionStatus.FAILED },
    deleteIdempotency = false,
  } = {},
) {
  const completedAt = new Date()
  const normalizedMessage = String(message || 'Execution worker failed.').slice(0, 191)
  const failureError = { message: normalizedMessage }

  const transitioned = await prisma.$transaction(async (tx) => {
    const updated = await tx.execution.updateMany({
      where: {
        id: executionId,
        status: { in: allowedStatuses },
      },
      data: {
        status: ExecutionStatus.FAILED,
        completedAt,
        errorMessage: normalizedMessage,
        error: failureError,
      },
    })
    if (updated.count === 0) return false

    await tx.executionNode.updateMany({
      where: {
        executionId,
        status: { in: ['PENDING', 'RUNNING'] },
      },
      data: {
        status: 'FAILED',
        completedAt,
        error: failureError,
      },
    })
    await tx.executionLog.create({
      data: {
        executionId,
        level: 'ERROR',
        message: normalizedMessage,
        metadata,
      },
    })
    if (deleteIdempotency) {
      await tx.executionIdempotency.deleteMany({
        where: { executionId },
      })
    }
    return true
  })

  if (!transitioned) return null
  const execution = await prisma.execution.findUnique({
    where: { id: executionId },
  })
  return execution ? serializeExecution(execution, true) : null
}

export async function executeExistingExecution(
  userId,
  workflowId,
  executionId,
  options = {},
) {
  const execution = await prisma.execution.findFirst({
    where: {
      id: executionId,
      workflowId,
      workflow: { userId },
    },
  })
  if (!execution) {
    throw createHttpError(404, 'Execution not found.')
  }
  const terminalStatuses = [
    ExecutionStatus.SUCCESS,
    ExecutionStatus.FAILED,
    ExecutionStatus.CANCELLED,
  ]
  if (terminalStatuses.includes(execution.status) ||
    (execution.status === ExecutionStatus.RUNNING && !options.alreadyClaimed)) {
    return {
      execution: serializeExecution(execution, true),
      result: {
        status: execution.status,
        output: execution.output ?? null,
        nodeResults: {},
        nodes: [],
        logs: [],
        reused: true,
      },
    }
  }
  return executeWorkflow(
    userId,
    workflowId,
    execution.input ?? {},
    undefined,
    {
      executionId,
      alreadyClaimed: Boolean(options.alreadyClaimed),
      useRedis: options.useRedis,
    },
  )
}

export async function listExecutions(userId, query = {}) {
  const page = Number.isInteger(Number(query.page)) && Number(query.page) > 0
    ? Number(query.page)
    : 1
  const limit = Number.isInteger(Number(query.limit)) &&
    Number(query.limit) > 0 &&
    Number(query.limit) <= 100
    ? Number(query.limit)
    : 20
  const skip = (page - 1) * limit

  const [items, total] = await prisma.$transaction([
    prisma.execution.findMany({
      where: { workflow: { userId } },
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
      include: { workflow: { select: { id: true, name: true } } },
    }),
    prisma.execution.count({ where: { workflow: { userId } } }),
  ])

  return {
    items: items.map((execution) => ({
      ...serializeExecution(execution),
      workflow: execution.workflow,
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  }
}

export async function getExecution(userId, executionId) {
  const execution = await prisma.execution.findFirst({
    where: {
      id: executionId,
      workflow: { userId },
    },
    include: {
      workflow: { select: { id: true, name: true } },
      logs: {
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      },
      nodes: {
        orderBy: [{ startedAt: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      },
    },
  })
  if (!execution) {
    throw createHttpError(404, 'Execution not found.')
  }
  return {
    ...serializeExecution(execution, true),
    workflow: execution.workflow,
    logs: execution.logs.map((log) => ({
      id: log.id,
      nodeId: log.nodeId,
      level: log.level,
      message: log.message,
      metadata: log.metadata,
      createdAt: log.createdAt,
    })),
    nodes: execution.nodes.map((node) => ({
      id: node.id,
      nodeId: node.nodeId,
      nodeType: node.nodeType,
      status: node.status,
      startedAt: node.startedAt,
      completedAt: node.completedAt,
      durationMs: node.durationMs,
      error: node.error,
    })),
  }
}
