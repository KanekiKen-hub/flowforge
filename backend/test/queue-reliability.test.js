import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import bcrypt from 'bcryptjs'

process.env.NODE_ENV = 'test'
process.env.JWT_SECRET =
  process.env.JWT_SECRET || 'node-test-only-queue-secret-long-enough'
process.env.JWT_EXPIRES_IN = '1h'

let prisma
let enqueueExecution
let createQueuedExecution
let dispatchQueuedExecution
let executeExistingExecution
let cancelExecution
let failExecutionFromQueue
let executeWorkflow
let enableWebhook
let receiveWebhook
let user
let workflow
const createdExecutionIds = []

before(async () => {
  ;({ prisma } = await import('../src/config/prisma.js'))
  ;({ enqueueExecution } = await import('../src/queue/executionQueue.js'))
  ;({
    createQueuedExecution,
    dispatchQueuedExecution,
    executeExistingExecution,
    cancelExecution,
    failExecutionFromQueue,
    executeWorkflow,
  } = await import('../src/services/execution.service.js'))
  ;({ enableWebhook, receiveWebhook } = await import(
    '../src/services/webhook.service.js'
  ))

  const passwordHash = await bcrypt.hash('QueueTest123!', 4)
  const suffix = randomUUID()
  user = await prisma.user.create({
    data: {
      name: 'Queue Reliability User',
      email: `queue-rel-${suffix}@example.com`,
      passwordHash,
    },
  })

  workflow = await prisma.workflow.create({
    data: {
      name: `Queue Workflow ${suffix}`,
      status: 'active',
      triggerType: 'webhook',
      triggerConfig: {},
      userId: user.id,
      nodes: {
        create: [
          {
            id: `trigger-${suffix}`,
            type: 'trigger',
            name: 'Webhook',
            config: { triggerType: 'webhook' },
          },
          {
            id: `transform-${suffix}`,
            type: 'action',
            name: 'Transform',
            config: {
              actionType: 'transform',
              operations: [
                { type: 'set-field', path: 'processed', value: true },
              ],
            },
          },
        ],
      },
      edges: {
        create: [
          {
            id: `edge-${suffix}`,
            sourceNodeId: `trigger-${suffix}`,
            targetNodeId: `transform-${suffix}`,
            sourceHandle: 'output',
            targetHandle: 'input',
          },
        ],
      },
    },
  })
})

after(async () => {
  if (createdExecutionIds.length > 0) {
    await prisma.execution.deleteMany({
      where: { id: { in: createdExecutionIds } },
    })
  }
  if (workflow) {
    await prisma.workflow.deleteMany({ where: { id: workflow.id } })
  }
  if (user) {
    await prisma.user.deleteMany({ where: { id: user.id } })
  }
  await prisma.$disconnect()
})

test('queue enqueue uses stable execution job ID for duplicate delivery', async () => {
  const calls = []
  const fakeQueue = {
    add: async (name, job, options) => {
      calls.push({ name, job, options })
      return { id: options.jobId }
    },
  }

  await enqueueExecution(
    { executionId: 'execution-123', workflowId: 'workflow-1', userId: 'user-1' },
    fakeQueue,
  )
  await enqueueExecution(
    { executionId: 'execution-123', workflowId: 'workflow-1', userId: 'user-1' },
    fakeQueue,
  )

  assert.equal(calls.length, 2)
  assert.equal(calls[0].name, 'execute-workflow')
  assert.equal(calls[0].options.jobId, 'execution-execution-123')
  assert.equal(calls[1].options.jobId, calls[0].options.jobId)
})

test('dispatchQueuedExecution marks execution FAILED and clears idempotency on queue error', async () => {
  const idempotencyKey = `key-${randomUUID()}`
  const queued = await createQueuedExecution(
    user.id,
    workflow.id,
    { orderId: 99 },
    idempotencyKey,
  )
  createdExecutionIds.push(queued.execution.id)
  assert.equal(queued.execution.status, 'PENDING')

  const dispatch = await dispatchQueuedExecution(
    queued,
    { userId: user.id, workflowId: workflow.id },
    {
      enqueueExecution: async () => {
        throw new Error('Redis unreachable')
      },
    },
  )

  assert.equal(dispatch.queued, false)
  assert.equal(dispatch.execution.status, 'FAILED')
  assert.equal(dispatch.execution.errorMessage, 'Execution could not be queued.')

  const persisted = await prisma.execution.findUnique({
    where: { id: queued.execution.id },
    include: { logs: true, idempotencies: true },
  })
  assert.equal(persisted.status, 'FAILED')
  assert.ok(persisted.completedAt)
  assert.equal(persisted.idempotencies.length, 0)
  assert.ok(persisted.logs.some((log) => /could not be queued/i.test(log.message)))

  // Retrying with the same Idempotency-Key after queue failure creates a new execution
  const retried = await createQueuedExecution(
    user.id,
    workflow.id,
    { orderId: 99 },
    idempotencyKey,
  )
  createdExecutionIds.push(retried.execution.id)
  assert.equal(retried.reused, false)
  assert.notEqual(retried.execution.id, queued.execution.id)
})

test('completed, cancelled, and already-running executions cannot be restarted', async () => {
  const queued = await createQueuedExecution(user.id, workflow.id, { step: 1 })
  createdExecutionIds.push(queued.execution.id)

  const firstRun = await executeExistingExecution(
    user.id,
    workflow.id,
    queued.execution.id,
  )
  assert.equal(firstRun.execution.status, 'SUCCESS')
  assert.equal(firstRun.result.output.processed, true)

  const replayRun = await executeExistingExecution(
    user.id,
    workflow.id,
    queued.execution.id,
  )
  assert.equal(replayRun.result.reused, true)
  assert.equal(replayRun.execution.status, 'SUCCESS')

  const cancelledQueued = await createQueuedExecution(user.id, workflow.id, { step: 2 })
  createdExecutionIds.push(cancelledQueued.execution.id)
  await cancelExecution(user.id, cancelledQueued.execution.id)

  const afterCancelRun = await executeExistingExecution(
    user.id,
    workflow.id,
    cancelledQueued.execution.id,
  )
  assert.equal(afterCancelRun.result.reused, true)
  assert.equal(afterCancelRun.execution.status, 'CANCELLED')

  const runningExec = await prisma.execution.create({
    data: {
      workflowId: workflow.id,
      status: 'RUNNING',
      input: {},
    },
  })
  createdExecutionIds.push(runningExec.id)
  const duplicateRunning = await executeExistingExecution(
    user.id,
    workflow.id,
    runningExec.id,
  )
  assert.equal(duplicateRunning.result.reused, true)
  assert.equal(duplicateRunning.execution.status, 'RUNNING')
})

test('failExecutionFromQueue recovers stalled RUNNING execution and active nodes to FAILED', async () => {
  const stalled = await prisma.execution.create({
    data: {
      workflowId: workflow.id,
      status: 'RUNNING',
      input: {},
      nodes: {
        create: {
          nodeId: 'node-running',
          nodeType: 'action',
          status: 'RUNNING',
          startedAt: new Date(),
        },
      },
    },
  })
  createdExecutionIds.push(stalled.id)

  const updated = await failExecutionFromQueue(stalled.id, {
    allowedStatuses: ['RUNNING'],
    message: 'Execution interrupted because the worker stopped unexpectedly.',
  })
  assert.equal(updated.status, 'FAILED')

  const persisted = await prisma.execution.findUnique({
    where: { id: stalled.id },
    include: { nodes: true, logs: true },
  })
  assert.equal(persisted.status, 'FAILED')
  assert.equal(persisted.nodes[0].status, 'FAILED')
  assert.ok(persisted.logs.some((log) => /stopped unexpectedly/i.test(log.message)))
})

test('cancelExecution prevents PENDING or RUNNING execution from overwriting CANCELLED', async () => {
  const queued = await createQueuedExecution(user.id, workflow.id, { x: 1 })
  createdExecutionIds.push(queued.execution.id)
  await cancelExecution(user.id, queued.execution.id)

  const result = await executeWorkflow(
    user.id,
    workflow.id,
    { x: 1 },
    undefined,
    { executionId: queued.execution.id, useRedis: false },
  )
  assert.equal(result.execution.status, 'CANCELLED')
})

test('webhook queue failure marks execution FAILED instead of leaving PENDING', async () => {
  const configured = await enableWebhook(user.id, workflow.id, {
    protocol: 'http',
    get: () => 'localhost:5000',
  })
  const received = await receiveWebhook(configured.webhookId, { event: 'ping' })
  createdExecutionIds.push(received.execution.id)
  assert.equal(received.execution.status, 'PENDING')

  const dispatch = await dispatchQueuedExecution(
    received,
    {
      userId: received.executionUserId,
      workflowId: received.execution.workflowId,
    },
    {
      enqueueExecution: async () => {
        throw new Error('Redis offline')
      },
    },
  )

  assert.equal(dispatch.queued, false)
  assert.equal(dispatch.execution.status, 'FAILED')
  const persisted = await prisma.execution.findUnique({
    where: { id: received.execution.id },
  })
  assert.equal(persisted.status, 'FAILED')
  assert.equal(persisted.errorMessage, 'Execution could not be queued.')
})
