import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import bcrypt from 'bcryptjs'

process.env.JWT_SECRET =
  process.env.JWT_SECRET || 'node-test-only-webhook-secret-long-enough'
process.env.JWT_EXPIRES_IN = '1h'

let app
let prisma
let server
let baseUrl
let userOne
let userTwo
let tokenOne
let tokenTwo
let workflow
let unsupportedWorkflow

before(async () => {
  ;({ default: app } = await import('../src/app.js'))
  ;({ prisma } = await import('../src/config/prisma.js'))

  const passwordHash = await bcrypt.hash('WebhookTest123!', 4)
  const suffix = randomUUID()
  userOne = await prisma.user.create({
    data: {
      name: 'Webhook Test One',
      email: `webhook-one-${suffix}@example.com`,
      passwordHash,
    },
  })
  userTwo = await prisma.user.create({
    data: {
      name: 'Webhook Test Two',
      email: `webhook-two-${suffix}@example.com`,
      passwordHash,
    },
  })

  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`
      resolve()
    })
  })

  const loginOne = await post('/api/auth/login', {
    email: userOne.email,
    password: 'WebhookTest123!',
  })
  const loginTwo = await post('/api/auth/login', {
    email: userTwo.email,
    password: 'WebhookTest123!',
  })
  tokenOne = loginOne.payload.data.token
  tokenTwo = loginTwo.payload.data.token

  workflow = await createWebhookWorkflow('active')
  unsupportedWorkflow = await createWebhookWorkflow('active', true)
})

after(async () => {
  for (const item of [workflow, unsupportedWorkflow]) {
    if (item) {
      await prisma.workflow.deleteMany({ where: { id: item.id } })
    }
  }
  await prisma.user.deleteMany({
    where: { id: { in: [userOne?.id, userTwo?.id].filter(Boolean) } },
  })
  await prisma.$disconnect()
  if (server) {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()))
    })
  }
})

async function request(path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, options)
  const payload = response.status === 204 ? null : await response.json()
  return { response, payload }
}

async function post(path, body, token) {
  return request(path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  })
}

async function createWebhookWorkflow(status, unsupportedAction = false) {
  const suffix = randomUUID()
  const item = await prisma.workflow.create({
    data: {
      name: `Webhook test ${suffix}`,
      status,
      triggerType: 'webhook',
      triggerConfig: {},
      userId: userOne.id,
    },
  })
  await prisma.workflowNode.create({
    data: {
      id: `trigger-${suffix}`,
      workflowId: item.id,
      type: 'trigger',
      name: 'Webhook',
      positionX: 100,
      positionY: 40,
      config: { triggerType: 'webhook', configuration: {} },
    },
  })
  if (unsupportedAction) {
    const actionId = `action-${suffix}`
    await prisma.workflowNode.create({
      data: {
        id: actionId,
        workflowId: item.id,
        type: 'action',
        name: 'Send Email',
        positionX: 100,
        positionY: 240,
        config: { actionType: 'send-email', configuration: {} },
      },
    })
    await prisma.workflowEdge.create({
      data: {
        id: `edge-${suffix}`,
        workflowId: item.id,
        sourceNodeId: `trigger-${suffix}`,
        targetNodeId: actionId,
        sourceHandle: 'output',
        targetHandle: 'input',
      },
    })
  }
  return item
}

test('enables and retrieves a secure webhook configuration', async () => {
  const enabled = await post(
    `/api/workflows/${workflow.id}/webhook/enable`,
    {},
    tokenOne,
  )
  assert.equal(enabled.response.status, 200)
  assert.equal(enabled.payload.data.webhook.webhookEnabled, true)
  assert.match(
    enabled.payload.data.webhook.webhookUrl,
    /\/api\/webhooks\/[a-f0-9]{64}$/,
  )
  assert.match(
    enabled.payload.data.webhook.webhookId,
    /^[a-f0-9]{64}$/,
  )

  const configured = await request(
    `/api/workflows/${workflow.id}/webhook`,
    { headers: { Authorization: `Bearer ${tokenOne}` } },
  )
  assert.equal(configured.response.status, 200)
  assert.equal(
    configured.payload.data.webhook.webhookId,
    enabled.payload.data.webhook.webhookId,
  )
})

test('rejects unauthorized and cross-user webhook management', async () => {
  const missing = await post(
    `/api/workflows/${workflow.id}/webhook/enable`,
    {},
  )
  assert.equal(missing.response.status, 401)

  const other = await post(
    `/api/workflows/${workflow.id}/webhook/enable`,
    {},
    tokenTwo,
  )
  assert.equal(other.response.status, 404)
})

test('rejects enabling a workflow without a webhook trigger', async () => {
  const suffix = randomUUID()
  const item = await prisma.workflow.create({
    data: {
      name: `No webhook trigger ${suffix}`,
      status: 'active',
      triggerType: 'scheduled',
      triggerConfig: {},
      userId: userOne.id,
    },
  })
  await prisma.workflowNode.create({
    data: {
      id: `action-${suffix}`,
      workflowId: item.id,
      type: 'action',
      name: 'Action',
      positionX: 100,
      positionY: 40,
      config: { actionType: 'send-notification', configuration: {} },
    },
  })

  const result = await post(
    `/api/workflows/${item.id}/webhook/enable`,
    {},
    tokenOne,
  )
  assert.equal(result.response.status, 400)
  await prisma.workflow.delete({ where: { id: item.id } })
})

test('accepts public webhook POST and persists execution input', async () => {
  const enabled = await post(
    `/api/workflows/${workflow.id}/webhook/enable`,
    {},
    tokenOne,
  )
  const webhookId = enabled.payload.data.webhook.webhookId
  const input = { orderId: 12345, customer: 'John', amount: 2500 }

  const received = await post(
    `/api/webhooks/${webhookId}`,
    input,
  )
  assert.equal(received.response.status, 202)
  assert.equal(received.payload.success, true)
  assert.equal(typeof received.payload.data.executionId, 'string')

  const execution = await prisma.execution.findUnique({
    where: { id: received.payload.data.executionId },
  })
  assert.equal(execution.input.orderId, 12345)
  assert.equal(execution.status, 'SUCCESS')
  await prisma.execution.delete({ where: { id: execution.id } })
})

test('rejects unknown, disabled, malformed, unsupported, and oversized webhooks', async () => {
  const unknown = await post(
    `/api/webhooks/${'a'.repeat(64)}`,
    { test: true },
  )
  assert.equal(unknown.response.status, 404)

  const enabled = await post(
    `/api/workflows/${workflow.id}/webhook/enable`,
    {},
    tokenOne,
  )
  const webhookId = enabled.payload.data.webhook.webhookId

  const disabled = await post(
    `/api/workflows/${workflow.id}/webhook/disable`,
    {},
    tokenOne,
  )
  assert.equal(disabled.response.status, 200)

  const disabledReceive = await post(
    `/api/webhooks/${webhookId}`,
    { test: true },
  )
  assert.equal(disabledReceive.response.status, 409)

  await post(`/api/workflows/${workflow.id}/webhook/enable`, {}, tokenOne)

  const malformed = await fetch(
    `${baseUrl}/api/webhooks/${webhookId}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"broken"',
    },
  )
  assert.equal(malformed.status, 400)

  const unsupported = await fetch(
    `${baseUrl}/api/webhooks/${webhookId}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: 'plain text',
    },
  )
  assert.equal(unsupported.status, 415)

  const oversized = await fetch(
    `${baseUrl}/api/webhooks/${webhookId}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: 'x'.repeat(70_000) }),
    },
  )
  assert.equal(oversized.status, 413)
})

test('records unsupported action failures from public webhook', async () => {
  const enabled = await post(
    `/api/workflows/${unsupportedWorkflow.id}/webhook/enable`,
    {},
    tokenOne,
  )
  const webhookId = enabled.payload.data.webhook.webhookId
  const received = await post(
    `/api/webhooks/${webhookId}`,
    { orderId: 42 },
  )
  assert.equal(received.response.status, 422)
  assert.equal(received.payload.data.status, 'FAILED')

  const execution = await prisma.execution.findUnique({
    where: { id: received.payload.data.executionId },
  })
  assert.equal(execution.status, 'FAILED')
  assert.match(execution.errorMessage, /Unsupported action node/)
  await prisma.execution.delete({ where: { id: execution.id } })
})
