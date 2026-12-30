import crypto from 'node:crypto'
import { prisma } from '../config/prisma.js'
import { createHttpError } from '../utils/httpError.js'
import { createQueuedExecution } from './execution.service.js'

function validateWebhookNode(workflow) {
  const webhookNodes = workflow.nodes.filter((node) =>
    node.type === 'trigger' &&
    node.config &&
    typeof node.config === 'object' &&
    node.config.triggerType === 'webhook',
  )
  if (webflowNodeCount(workflow.nodes) !== 1) {
    throw createHttpError(400, 'Workflow must contain exactly one Webhook Trigger node.')
  }
  return webhookNodes[0]
}

function webflowNodeCount(nodes) {
  return nodes.filter((node) =>
    node.type === 'trigger' &&
    node.config &&
    typeof node.config === 'object' &&
    node.config.triggerType === 'webhook',
  ).length
}

export async function getWebhookConfiguration(userId, workflowId, request) {
  const workflow = await prisma.workflow.findFirst({
    where: { id: workflowId, userId },
    include: { nodes: true },
  })
  if (!workflow) throw createHttpError(404, 'Workflow not found.')

  return serializeWebhookConfiguration(workflow, request)
}

export async function enableWebhook(userId, workflowId, request) {
  const workflow = await prisma.workflow.findFirst({
    where: { id: workflowId, userId },
    include: { nodes: true },
  })
  if (!workflow) throw createHttpError(404, 'Workflow not found.')
  validateWebhookNode(workflow)

  const webhookId =
    workflow.webhookId || crypto.randomBytes(32).toString('hex')
  const updated = await prisma.workflow.update({
    where: { id: workflow.id },
    data: {
      webhookId,
      webhookEnabled: true,
      webhookCreatedAt: workflow.webhookCreatedAt ?? new Date(),
    },
  })
  return serializeWebhookConfiguration(updated, request)
}

export async function disableWebhook(userId, workflowId) {
  const workflow = await prisma.workflow.findFirst({
    where: { id: workflowId, userId },
  })
  if (!workflow) throw createHttpError(404, 'Workflow not found.')
  return prisma.workflow.update({
    where: { id: workflow.id },
    data: { webhookEnabled: false },
  })
}

function serializeWebhookConfiguration(workflow, request) {
  const enabled = Boolean(workflow.webhookEnabled && workflow.webhookId)
  const baseUrl =
    process.env.PUBLIC_API_URL ||
    `${request.protocol}://${request.get('host')}`
  const webhookUrl =
    enabled
      ? `${baseUrl.replace(/\/$/, '')}/api/webhooks/${workflow.webhookId}`
      : null
  return {
    workflowId: workflow.id,
    webhookId: workflow.webhookId,
    webhookEnabled: enabled,
    webhookCreatedAt: workflow.webhookCreatedAt,
    webhookUrl,
  }
}

export async function receiveWebhook(webhookId, payload, idempotencyKey) {
  if (!/^[a-f0-9]{64}$/.test(webhookId)) {
    throw createHttpError(404, 'Webhook not found.')
  }
  if (payload === null ||
    typeof payload !== 'object' ||
    Array.isArray(payload)) {
    throw createHttpError(400, 'Webhook payload must be a JSON object.')
  }

  const workflow = await prisma.workflow.findUnique({
    where: { webhookId },
    include: { nodes: true },
  })
  if (!workflow) throw createHttpError(404, 'Webhook not found.')
  if (!workflow.webhookEnabled) {
    throw createHttpError(409, 'Webhook is disabled.')
  }
  if (workflow.status !== 'active') {
    throw createHttpError(409, 'Workflow is not active.')
  }
  validateWebhookNode(workflow)

  const queued = await createQueuedExecution(
    workflow.userId,
    workflow.id,
    payload,
    idempotencyKey,
  )
  return { ...queued, executionUserId: workflow.userId }
}
