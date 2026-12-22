import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import bcrypt from 'bcryptjs'

const runId = randomUUID().slice(0, 8)
process.env.NODE_ENV = 'development'
process.env.EXECUTION_QUEUE_NAME = `flowforge-int-${runId}`
process.env.WORKER_CONCURRENCY = '2'
process.env.JWT_SECRET =
  process.env.JWT_SECRET || 'node-test-only-redis-integration-secret-long'
process.env.JWT_EXPIRES_IN = '1h'

let app
let prisma
let server
let baseUrl
let workerBundle
let closeExecutionQueue
let closeCancellationBus
let closeRedisConnection
let getExecutionQueue
let user
let token
const createdWorkflowIds = []
const createdExecutionIds = []

async function waitForExecutionStatus(executionId, expectedStatuses, timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const execution = await prisma.execution.findUnique({
      where: { id: executionId },
      include: { nodes: true, logs: true },
    })
    if (execution && expectedStatuses.includes(execution.status)) {
      return execution
    }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw new Error(`Timed out waiting for execution ${executionId} to reach ${expectedStatuses.join('/')}`)
}

async function request(path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, options)
  const payload = response.status === 204 ? null : await response.json()
  return { response, payload }
}

async function post(path, body, authToken, extraHeaders = {}) {
  return request(path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      ...extraHeaders,
    },
    body: JSON.stringify(body),
  })
}

before(async () => {
  ;({ default: app } = await import('../src/app.js'))
  ;({ prisma } = await import('../src/config/prisma.js'))
  const { createExecutionWorker } = await import('../src/queue/executionWorker.js')
  ;({ getExecutionQueue, closeExecutionQueue } = await import('../src/queue/executionQueue.js'))
  ;({ closeCancellationBus } = await import('../src/queue/cancellationBus.js'))
  ;({ closeRedisConnection } = await import('../src/queue/redisConnection.js'))

  workerBundle = createExecutionWorker()
  await workerBundle.worker.waitUntilReady()

  const passwordHash = await bcrypt.hash('IntegrationTest123!', 4)
  user = await prisma.user.create({
    data: {
      name: 'Redis Integration User',
      email: `redis-int-${runId}@example.com`,
      passwordHash,
    },
  })

  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`
      resolve()
    })
  })

  const login = await post('/api/auth/login', {
    email: user.email,
    password: 'IntegrationTest123!',
  })
  token = login.payload.data.token
})

after(async () => {
  if (workerBundle) {
    try {
      await workerBundle.worker.close()
    } catch {
      // Ignore worker close errors during cleanup
    }
    await closeRedisConnection(workerBundle.connection)
  }
  try {
    const queue = getExecutionQueue()
    await queue.obliterate({ force: true })
  } catch {
    // Queue cleanup best effort
  }
  await closeCancellationBus()
  await closeExecutionQueue()

  if (createdExecutionIds.length > 0) {
    await prisma.execution.deleteMany({
      where: { id: { in: createdExecutionIds } },
    })
  }
  if (createdWorkflowIds.length > 0) {
    await prisma.workflow.deleteMany({
      where: { id: { in: createdWorkflowIds } },
    })
  }
  if (user) {
    await prisma.user.deleteMany({ where: { id: user.id } })
  }
  await prisma.$disconnect()
  if (server) {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()))
    })
  }
})

async function createWorkflowWithNodes(nodes, edges) {
  const suffix = randomUUID().slice(0, 8)
  const wf = await prisma.workflow.create({
    data: {
      name: `Int Workflow ${suffix}`,
      status: 'active',
      triggerType: 'webhook',
      triggerConfig: {},
      userId: user.id,
      nodes: { create: nodes },
      edges: { create: edges },
    },
  })
  createdWorkflowIds.push(wf.id)
  return wf
}

test('Redis+BullMQ executes active workflow end-to-end and persists output and logs', async () => {
  const suffix = randomUUID().slice(0, 8)
  const wf = await createWorkflowWithNodes(
    [
      {
        id: `t-${suffix}`,
        type: 'trigger',
        name: 'Trigger',
        config: { triggerType: 'webhook' },
      },
      {
        id: `c-${suffix}`,
        type: 'condition',
        name: 'Amount Check',
        config: { field: 'amount', operator: 'greater-than', value: 100 },
      },
      {
        id: `a-${suffix}`,
        type: 'action',
        name: 'Transform',
        config: {
          actionType: 'transform',
          operations: [
            { type: 'set-field', path: 'approved', value: true },
          ],
        },
      },
    ],
    [
      {
        id: `e1-${suffix}`,
        sourceNodeId: `t-${suffix}`,
        targetNodeId: `c-${suffix}`,
        sourceHandle: 'output',
        targetHandle: 'input',
      },
      {
        id: `e2-${suffix}`,
        sourceNodeId: `c-${suffix}`,
        targetNodeId: `a-${suffix}`,
        sourceHandle: 'true',
        targetHandle: 'input',
      },
    ],
  )

  const { response, payload } = await post(
    `/api/workflows/${wf.id}/execute`,
    { input: { amount: 250 } },
    token,
  )
  assert.equal(response.status, 202)
  assert.equal(payload.data.execution.status, 'PENDING')
  createdExecutionIds.push(payload.data.execution.id)

  const completed = await waitForExecutionStatus(payload.data.execution.id, ['SUCCESS'])
  assert.equal(completed.output.approved, true)
  assert.equal(completed.output.amount, 250)
  assert.equal(completed.nodes.length, 3)
  assert.ok(completed.nodes.every((node) => node.status === 'SUCCESS'))
  assert.ok(completed.logs.some((log) => log.message === 'Execution completed'))
})

test('Redis+BullMQ persists workflow failure details and node status', async () => {
  const suffix = randomUUID().slice(0, 8)
  const wf = await createWorkflowWithNodes(
    [
      {
        id: `t-${suffix}`,
        type: 'trigger',
        name: 'Trigger',
        config: { triggerType: 'webhook' },
      },
      {
        id: `a-${suffix}`,
        type: 'action',
        name: 'Unsupported',
        config: { actionType: 'send-email', configuration: {} },
      },
    ],
    [
      {
        id: `e1-${suffix}`,
        sourceNodeId: `t-${suffix}`,
        targetNodeId: `a-${suffix}`,
        sourceHandle: 'output',
        targetHandle: 'input',
      },
    ],
  )

  const { response, payload } = await post(
    `/api/workflows/${wf.id}/execute`,
    { input: { hello: 'world' } },
    token,
  )
  assert.equal(response.status, 202)
  createdExecutionIds.push(payload.data.execution.id)

  const failed = await waitForExecutionStatus(payload.data.execution.id, ['FAILED'])
  assert.match(failed.errorMessage, /Unsupported action node/)
  const failedNode = failed.nodes.find((node) => node.nodeId === `a-${suffix}`)
  assert.equal(failedNode.status, 'FAILED')
  assert.match(failedNode.error.message, /Unsupported action node/)
})

test('Redis+BullMQ enforces Idempotency-Key without double execution', async () => {
  const suffix = randomUUID().slice(0, 8)
  const wf = await createWorkflowWithNodes(
    [
      {
        id: `t-${suffix}`,
        type: 'trigger',
        name: 'Trigger',
        config: { triggerType: 'webhook' },
      },
    ],
    [],
  )

  const key = `idem-${randomUUID()}`
  const first = await post(
    `/api/workflows/${wf.id}/execute`,
    { input: { seq: 1 } },
    token,
    { 'Idempotency-Key': key },
  )
  assert.equal(first.response.status, 202)
  createdExecutionIds.push(first.payload.data.execution.id)

  const second = await post(
    `/api/workflows/${wf.id}/execute`,
    { input: { seq: 1 } },
    token,
    { 'Idempotency-Key': key },
  )
  assert.equal(second.response.status, 202)
  assert.equal(second.payload.data.reused, true)
  assert.equal(second.payload.data.execution.id, first.payload.data.execution.id)

  await waitForExecutionStatus(first.payload.data.execution.id, ['SUCCESS'])
  const count = await prisma.execution.count({ where: { workflowId: wf.id } })
  assert.equal(count, 1)
})

test('Redis+BullMQ executes public webhook triggers end-to-end', async () => {
  const suffix = randomUUID().slice(0, 8)
  const wf = await createWorkflowWithNodes(
    [
      {
        id: `t-${suffix}`,
        type: 'trigger',
        name: 'Webhook',
        config: { triggerType: 'webhook' },
      },
      {
        id: `a-${suffix}`,
        type: 'action',
        name: 'Transform',
        config: {
          actionType: 'transform',
          operations: [
            { type: 'set-field', path: 'source', value: 'webhook' },
          ],
        },
      },
    ],
    [
      {
        id: `e-${suffix}`,
        sourceNodeId: `t-${suffix}`,
        targetNodeId: `a-${suffix}`,
        sourceHandle: 'output',
        targetHandle: 'input',
      },
    ],
  )

  const enabled = await post(`/api/workflows/${wf.id}/webhook/enable`, {}, token)
  assert.equal(enabled.response.status, 200)
  const webhookId = enabled.payload.data.webhook.webhookId

  const triggered = await post(`/api/webhooks/${webhookId}`, { event: 'order.paid' })
  assert.equal(triggered.response.status, 202)
  createdExecutionIds.push(triggered.payload.data.executionId)

  const completed = await waitForExecutionStatus(
    triggered.payload.data.executionId,
    ['SUCCESS'],
  )
  assert.equal(completed.output.event, 'order.paid')
  assert.equal(completed.output.source, 'webhook')
})

test('Redis+BullMQ cancels queued execution cleanly without running nodes after pause/resume', async () => {
  const suffix = randomUUID().slice(0, 8)
  const wf = await createWorkflowWithNodes(
    [
      {
        id: `t-${suffix}`,
        type: 'trigger',
        name: 'Trigger',
        config: { triggerType: 'webhook' },
      },
    ],
    [],
  )

  await workerBundle.worker.pause()
  const enqueued = await post(
    `/api/workflows/${wf.id}/execute`,
    { input: { test: 'cancel-queued' } },
    token,
  )
  assert.equal(enqueued.response.status, 202)
  const execId = enqueued.payload.data.execution.id
  createdExecutionIds.push(execId)

  const cancelled = await post(`/api/executions/${execId}/cancel`, {}, token)
  assert.equal(cancelled.response.status, 200)
  assert.equal(cancelled.payload.data.execution.status, 'CANCELLED')

  await workerBundle.worker.resume()
  await new Promise((resolve) => setTimeout(resolve, 400))

  const persisted = await prisma.execution.findUnique({
    where: { id: execId },
    include: { nodes: true },
  })
  assert.equal(persisted.status, 'CANCELLED')
  assert.equal(persisted.nodes.length, 0)
})
