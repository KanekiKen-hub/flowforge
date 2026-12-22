import { prisma } from '../config/prisma.js'
import { createHttpError } from '../utils/httpError.js'
import { isPlainObject } from '../utils/validation.js'

const MAX_ITEMS = 500
const NODE_TYPES = new Set(['trigger', 'condition', 'action'])

function validateName(name) {
  if (typeof name !== 'string' || name.trim().length < 1 || name.trim().length > 191) {
    throw createHttpError(400, 'Workflow name must be between 1 and 191 characters.')
  }
  return name.trim()
}

function validateDescription(description) {
  if (description === undefined) return undefined
  if (typeof description !== 'string' || description.length > 191) {
    throw createHttpError(400, 'Workflow description must be a string of at most 191 characters.')
  }
  return description.trim()
}

function validateWorkflowId(id) {
  if (typeof id !== 'string' || id.length < 1 || id.length > 191) {
    throw createHttpError(400, 'Invalid workflow ID.')
  }
  return id
}

async function findOwnedWorkflow(workflowId, userId, includeDefinition = false) {
  validateWorkflowId(workflowId)
  const workflow = await prisma.workflow.findFirst({
    where: { id: workflowId, userId },
    include: includeDefinition
      ? { nodes: true, edges: true }
      : undefined,
  })
  if (!workflow) {
    throw createHttpError(404, 'Workflow not found.')
  }
  return workflow
}

function serializeNode(node) {
  return {
    id: node.id,
    workflowId: node.workflowId,
    type: node.type,
    name: node.name,
    positionX: node.positionX,
    positionY: node.positionY,
    config: node.config,
    createdAt: node.createdAt,
    updatedAt: node.updatedAt,
  }
}

function serializeEdge(edge) {
  return {
    id: edge.id,
    workflowId: edge.workflowId,
    sourceNodeId: edge.sourceNodeId,
    targetNodeId: edge.targetNodeId,
    sourceHandle: edge.sourceHandle,
    targetHandle: edge.targetHandle,
    createdAt: edge.createdAt,
  }
}

export async function createWorkflow(userId, body = {}) {
  const name = validateName(body.name)
  const description = validateDescription(body.description)
  const status =
    typeof body.status === 'string' && ['draft', 'active', 'paused', 'archived'].includes(body.status)
      ? body.status
      : 'draft'
  const triggerType =
    typeof body.triggerType === 'string' && body.triggerType.trim()
      ? body.triggerType.trim().slice(0, 191)
      : 'manual'
  const triggerConfig =
    isPlainObject(body.triggerConfig) ? body.triggerConfig : {}

  const hasInitialDefinition =
    Array.isArray(body.nodes) || Array.isArray(body.edges)
  let initialNodes = []
  let initialEdges = []

  if (hasInitialDefinition) {
    const definition = validateWorkflowDefinition({
      nodes: body.nodes ?? [],
      edges: body.edges ?? [],
    })
    initialNodes = definition.nodes
    initialEdges = definition.edges
  }

  const workflow = await prisma.$transaction(async (tx) => {
    if (initialNodes.length > 0) {
      const existingNodes = await tx.workflowNode.findMany({
        where: { id: { in: initialNodes.map((node) => node.id) } },
        select: { id: true, workflowId: true },
      })
      if (existingNodes.length > 0) {
        throw createHttpError(409, 'A node ID is already used by another workflow.')
      }
    }

    if (initialEdges.length > 0) {
      const existingEdges = await tx.workflowEdge.findMany({
        where: { id: { in: initialEdges.map((edge) => edge.id) } },
        select: { id: true, workflowId: true },
      })
      if (existingEdges.length > 0) {
        throw createHttpError(409, 'An edge ID is already used by another workflow.')
      }
    }

    const createdWorkflow = await tx.workflow.create({
      data: {
        name,
        description: description ?? null,
        status,
        triggerType,
        triggerConfig,
        userId,
      },
    })

    for (const node of initialNodes) {
      await tx.workflowNode.create({
        data: {
          ...node,
          workflowId: createdWorkflow.id,
        },
      })
    }

    for (const edge of initialEdges) {
      await tx.workflowEdge.create({
        data: {
          ...edge,
          workflowId: createdWorkflow.id,
        },
      })
    }

    return createdWorkflow
  })

  return findOwnedWorkflow(workflow.id, userId, true)
}

export async function listWorkflows(userId, query = {}) {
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
    prisma.workflow.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
      skip,
      take: limit,
      include: { _count: { select: { nodes: true, edges: true } } },
    }),
    prisma.workflow.count({ where: { userId } }),
  ])

  return {
    items: items.map((workflow) => ({
      id: workflow.id,
      name: workflow.name,
      description: workflow.description,
      status: workflow.status,
      triggerType: workflow.triggerType,
      triggerConfig: workflow.triggerConfig,
      createdAt: workflow.createdAt,
      updatedAt: workflow.updatedAt,
      nodeCount: workflow._count.nodes,
      edgeCount: workflow._count.edges,
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  }
}

export async function getWorkflow(userId, workflowId) {
  const workflow = await findOwnedWorkflow(workflowId, userId, true)
  return {
    ...workflow,
    nodes: workflow.nodes.map(serializeNode),
    edges: workflow.edges.map(serializeEdge),
  }
}

export async function updateWorkflow(userId, workflowId, body = {}) {
  await findOwnedWorkflow(workflowId, userId, false)

  const data = {}
  if (body.name !== undefined) data.name = validateName(body.name)
  if (body.description !== undefined) data.description = validateDescription(body.description)

  if (body.status !== undefined) {
    if (typeof body.status !== 'string' ||
      !['draft', 'active', 'paused', 'archived'].includes(body.status)) {
      throw createHttpError(400, 'Invalid workflow status.')
    }
    data.status = body.status
  }

  if (body.triggerType !== undefined) {
    if (typeof body.triggerType !== 'string' ||
      body.triggerType.trim().length < 1 ||
      body.triggerType.length > 191) {
      throw createHttpError(400, 'Invalid workflow trigger type.')
    }
    data.triggerType = body.triggerType.trim()
  }

  if (body.triggerConfig !== undefined) {
    if (!isPlainObject(body.triggerConfig)) {
      throw createHttpError(400, 'triggerConfig must be a JSON object.')
    }
    data.triggerConfig = body.triggerConfig
  }

  if (Object.keys(data).length === 0) {
    throw createHttpError(400, 'At least one workflow field is required.')
  }

  return prisma.workflow.update({
    where: { id: workflowId },
    data,
  })
}

function validateNode(node, index) {
  if (!isPlainObject(node)) {
    throw createHttpError(400, `Invalid node at index ${index}.`)
  }
  const id = typeof node.id === 'string' ? node.id.trim() : ''
  const type = typeof node.type === 'string' ? node.type.trim() : ''
  if (!id || id.length > 191) {
    throw createHttpError(400, `Node ${index} has an invalid ID.`)
  }
  if (!NODE_TYPES.has(type)) {
    throw createHttpError(400, `Node ${index} has an invalid type.`)
  }
  const nameSource =
    typeof node.name === 'string'
      ? node.name
      : isPlainObject(node.data) && typeof node.data.name === 'string'
        ? node.data.name
        : type
  const name = nameSource.trim().slice(0, 191)
  if (!name) {
    throw createHttpError(400, `Node ${index} has an invalid name.`)
  }

  const position = isPlainObject(node.position) ? node.position : {}
  const positionX =
    typeof node.positionX === 'number'
      ? node.positionX
      : typeof position.x === 'number'
        ? position.x
        : 0
  const positionY =
    typeof node.positionY === 'number'
      ? node.positionY
      : typeof position.y === 'number'
        ? position.y
        : 0
  if (!Number.isFinite(positionX) || !Number.isFinite(positionY)) {
    throw createHttpError(400, `Node ${index} has invalid coordinates.`)
  }

  const config =
    isPlainObject(node.config)
      ? node.config
      : isPlainObject(node.data)
        ? node.data
        : {}

  return { id, type, name, positionX, positionY, config }
}

function validateEdge(edge, index) {
  if (!isPlainObject(edge)) {
    throw createHttpError(400, `Invalid edge at index ${index}.`)
  }
  const id = typeof edge.id === 'string' ? edge.id.trim() : ''
  const sourceNodeId =
    typeof edge.sourceNodeId === 'string'
      ? edge.sourceNodeId
      : typeof edge.source === 'string'
        ? edge.source
        : ''
  const targetNodeId =
    typeof edge.targetNodeId === 'string'
      ? edge.targetNodeId
      : typeof edge.target === 'string'
        ? edge.target
        : ''
  if (!id || id.length > 191 || !sourceNodeId || !targetNodeId ||
    sourceNodeId.length > 191 || targetNodeId.length > 191) {
    throw createHttpError(400, `Edge ${index} has invalid identifiers.`)
  }

  const sourceHandle =
    typeof edge.sourceHandle === 'string' ? edge.sourceHandle.slice(0, 191) : null
  const targetHandle =
    typeof edge.targetHandle === 'string' ? edge.targetHandle.slice(0, 191) : null

  return { id, sourceNodeId, targetNodeId, sourceHandle, targetHandle }
}

function validateWorkflowDefinition(body = {}) {
  if (!Array.isArray(body.nodes) || !Array.isArray(body.edges)) {
    throw createHttpError(400, 'nodes and edges must be arrays.')
  }
  if (body.nodes.length > MAX_ITEMS || body.edges.length > MAX_ITEMS) {
    throw createHttpError(400, 'Workflow definition exceeds the item limit.')
  }

  const nodes = body.nodes.map(validateNode)
  const edges = body.edges.map(validateEdge)

  const nodeIds = new Set(nodes.map((node) => node.id))
  if (nodeIds.size !== nodes.length) {
    throw createHttpError(400, 'Duplicate node IDs are not allowed.')
  }
  const edgeIds = new Set(edges.map((edge) => edge.id))
  if (edgeIds.size !== edges.length) {
    throw createHttpError(400, 'Duplicate edge IDs are not allowed.')
  }

  for (const edge of edges) {
    if (!nodeIds.has(edge.sourceNodeId) || !nodeIds.has(edge.targetNodeId)) {
      throw createHttpError(400, 'An edge references a missing node.')
    }
  }

  return { nodes, edges }
}

export async function saveWorkflowDefinition(userId, workflowId, body = {}) {
  await findOwnedWorkflow(workflowId, userId, false)
  const { nodes, edges } = validateWorkflowDefinition(body)

  const existingNodes = await prisma.workflowNode.findMany({
    where: { id: { in: nodes.map((node) => node.id) } },
    select: { id: true, workflowId: true },
  })
  const conflictingNode = existingNodes.find((node) => node.workflowId !== workflowId)
  if (conflictingNode) {
    throw createHttpError(409, 'A node ID is already used by another workflow.')
  }

  const existingEdges = await prisma.workflowEdge.findMany({
    where: { id: { in: edges.map((edge) => edge.id) } },
    select: { id: true, workflowId: true },
  })
  const conflictingEdge = existingEdges.find((edge) => edge.workflowId !== workflowId)
  if (conflictingEdge) {
    throw createHttpError(409, 'An edge ID is already used by another workflow.')
  }

  await prisma.$transaction(async (tx) => {
    await tx.workflowEdge.deleteMany({ where: { workflowId } })
    await tx.workflowNode.deleteMany({
      where: {
        workflowId,
        id: { notIn: nodes.map((node) => node.id) },
      },
    })

    for (const node of nodes) {
      await tx.workflowNode.upsert({
        where: { id: node.id },
        create: { ...node, workflowId },
        update: {
          workflowId,
          type: node.type,
          name: node.name,
          positionX: node.positionX,
          positionY: node.positionY,
          config: node.config,
        },
      })
    }

    for (const edge of edges) {
      await tx.workflowEdge.upsert({
        where: { id: edge.id },
        create: { ...edge, workflowId },
        update: {
          workflowId,
          sourceNodeId: edge.sourceNodeId,
          targetNodeId: edge.targetNodeId,
          sourceHandle: edge.sourceHandle,
          targetHandle: edge.targetHandle,
        },
      })
    }

    await tx.workflow.update({
      where: { id: workflowId },
      data: { updatedAt: new Date() },
    })
  })

  return getWorkflow(userId, workflowId)
}

export async function deleteWorkflow(userId, workflowId) {
  await findOwnedWorkflow(workflowId, userId, false)
  await prisma.workflow.delete({ where: { id: workflowId } })
}
