import { prisma } from '../config/prisma.js'
import { createHttpError } from '../utils/httpError.js'
import { ExecutionStatus } from '../execution/executionStatus.js'
import { createExecutionLogger } from '../execution/executionLogger.js'
import { validateTriggerInput } from '../execution/triggerHandler.js'
import { executeNode } from '../execution/nodeExecutor.js'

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

function serializeExecution(execution) {
  return {
    id: execution.id,
    workflowId: execution.workflowId,
    status: execution.status,
    startedAt: execution.startedAt,
    completedAt: execution.completedAt,
    errorMessage: execution.errorMessage,
    createdAt: execution.createdAt,
  }
}

export async function executeWorkflow(userId, workflowId, input = {}) {
  const workflow = await prisma.workflow.findFirst({
    where: { id: workflowId, userId },
    include: { nodes: true, edges: true },
  })
  if (!workflow) {
    throw createHttpError(404, 'Workflow not found.')
  }
  if (workflow.status !== 'active') {
    throw createHttpError(409, 'Only active workflows can be executed.')
  }

  const execution = await prisma.execution.create({
    data: {
      workflowId: workflow.id,
      status: ExecutionStatus.PENDING,
    },
  })

  const logger = createExecutionLogger(execution.id)
  logger.log('Execution created')

  try {
    const graph = validateGraph(workflow.nodes, workflow.edges)
    const triggerInput = validateTriggerInput(graph.trigger, input)

    await prisma.execution.update({
      where: { id: execution.id },
      data: { status: ExecutionStatus.RUNNING },
    })
    logger.log('Execution started')

    const nodeResults = {}
    let currentOutput = triggerInput
    let currentNodeId = graph.trigger.id
    const visited = new Set()
    const resultNodes = []

    while (currentNodeId) {
      if (visited.has(currentNodeId)) {
        throw createHttpError(400, 'Workflow execution encountered a cycle.')
      }
      visited.add(currentNodeId)

      const node = graph.nodeById.get(currentNodeId)
      const nodeResult = executeNode(node, currentOutput)
      nodeResults[node.id] = nodeResult.output
      resultNodes.push({
        id: node.id,
        type: node.type,
        status: 'SUCCESS',
      })
      logger.log(`Node ${node.id} completed`)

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
      currentOutput = nodeResult.output
      currentNodeId = selectedEdges[0].targetNodeId
    }

    const completed = await prisma.execution.update({
      where: { id: execution.id },
      data: {
        status: ExecutionStatus.SUCCESS,
        completedAt: new Date(),
        errorMessage: null,
      },
    })

    return {
      execution: serializeExecution(completed),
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
    const failed = await prisma.execution.update({
      where: { id: execution.id },
      data: {
        status: ExecutionStatus.FAILED,
        completedAt: new Date(),
        errorMessage: message,
      },
    })
    return {
      execution: serializeExecution(failed),
      result: {
        status: ExecutionStatus.FAILED,
        output: null,
        nodeResults: {},
        nodes: [],
        logs: logger.toJSON(),
        error: message,
      },
    }
  }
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
    include: { workflow: { select: { id: true, name: true } } },
  })
  if (!execution) {
    throw createHttpError(404, 'Execution not found.')
  }
  return {
    ...serializeExecution(execution),
    workflow: execution.workflow,
  }
}
