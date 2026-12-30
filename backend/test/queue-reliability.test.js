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
let executeExistingExecution
let cancelExecution
let failExecutionFromQueue
let executeWorkflow
let enableWebhook
let receiveWebhook
let dispatchOutboxBatch
let releaseStaleClaims
let reconcileOrphanedExecutions
let computeOutboxBackoffMs
let user
let workflow
const createdExecutionIds = []

before(async () => {
  ;({ prisma } = await import('../src/config/prisma.js'))
  ;({ enqueueExecution } = await import('../src/queue/executionQueue.js'))
  ;({
    createQueuedExecution,
    executeExistingExecution,
    cancelExecution,
    failExecutionFromQueue,
    executeWorkflow,
  } = await import('../src/services/execution.service.js'))
  ;({ enableWebhook, receiveWebhook } = await import(
    '../src/services/webhook.service.js'
  ))
  ;({
    dispatchOutboxBatch,
    releaseStaleClaims,
    reconcileOrphanedExecutions,
    computeOutboxBackoffMs,
  } = await import('../src/services/outbox.service.js'))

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

test('createQueuedExecution creates Execution, OutboxEvent, and Idempotency atomically and rolls back on failure', async () => {
  const key = `atomic-${randomUUID()}`
  const queued = await createQueuedExecution(
    user.id,
    workflow.id,
    { orderId: 101 },
    key,
  )
  createdExecutionIds.push(queued.execution.id)

  const persisted = await prisma.execution.findUnique({
    where: { id: queued.execution.id },
    include: { outboxEvents: true, idempotencies: true },
  })
  assert.equal(persisted.status, 'PENDING')
  assert.equal(persisted.outboxEvents.length, 1)
  assert.equal(persisted.outboxEvents[0].eventType, 'execution.created')
  assert.equal(persisted.outboxEvents[0].status, 'PENDING')
  assert.equal(persisted.idempotencies.length, 1)

  const rollbackKey = `rollback-${randomUUID()}`
  let createdDuringFailedTxId = null
  await assert.rejects(
    createQueuedExecution(
      user.id,
      workflow.id,
      { orderId: 102 },
      rollbackKey,
      {
        afterOutboxTransactionSteps: async (_tx, created) => {
          createdDuringFailedTxId = created.id
          throw new Error('Simulated DB failure before commit')
        },
      },
    ),
    /Simulated DB failure/,
  )

  assert.ok(createdDuringFailedTxId)
  const rolledBackExec = await prisma.execution.findUnique({
    where: { id: createdDuringFailedTxId },
  })
  const rolledBackOutbox = await prisma.outboxEvent.findMany({
    where: { executionId: createdDuringFailedTxId },
  })
  const rolledBackIdem = await prisma.executionIdempotency.findUnique({
    where: {
      userId_workflowId_key: {
        userId: user.id,
        workflowId: workflow.id,
        key: rollbackKey,
      },
    },
  })
  assert.equal(rolledBackExec, null)
  assert.equal(rolledBackOutbox.length, 0)
  assert.equal(rolledBackIdem, null)
})

test('webhook trigger persists Execution and OutboxEvent atomically', async () => {
  const configured = await enableWebhook(user.id, workflow.id, {
    protocol: 'http',
    get: () => 'localhost:5000',
  })
  const received = await receiveWebhook(configured.webhookId, { event: 'ping' })
  createdExecutionIds.push(received.execution.id)
  assert.equal(received.execution.status, 'PENDING')

  const outbox = await prisma.outboxEvent.findUnique({
    where: {
      executionId_eventType: {
        executionId: received.execution.id,
        eventType: 'execution.created',
      },
    },
  })
  assert.ok(outbox)
  assert.equal(outbox.status, 'PENDING')
  assert.equal(outbox.payload.executionId, received.execution.id)
  assert.equal(outbox.payload.workflowId, workflow.id)
  assert.equal(outbox.payload.userId, user.id)
})

test('outbox dispatcher retries temporary queue outages with bounded exponential backoff and fails after maxAttempts', async () => {
  assert.equal(computeOutboxBackoffMs(1, 500, 30000), 500)
  assert.equal(computeOutboxBackoffMs(2, 500, 30000), 1000)
  assert.equal(computeOutboxBackoffMs(3, 500, 30000), 2000)
  assert.equal(computeOutboxBackoffMs(10, 500, 30000), 30000)

  const queued = await createQueuedExecution(user.id, workflow.id, { retry: 1 })
  createdExecutionIds.push(queued.execution.id)
  const scope = { executionIds: [queued.execution.id] }

  const firstAttempt = await dispatchOutboxBatch({
    dispatcherId: 'test-dispatcher-backoff',
    baseBackoffMs: 500,
    maxBackoffMs: 2000,
    maxAttempts: 3,
    ...scope,
    enqueueExecution: async () => {
      throw new Error('Redis connection refused')
    },
  })
  assert.equal(firstAttempt.results[0].outcome, 'retry_scheduled')
  assert.equal(firstAttempt.results[0].attempts, 1)
  assert.equal(firstAttempt.results[0].delayMs, 500)

  const afterFirst = await prisma.outboxEvent.findUnique({
    where: {
      executionId_eventType: {
        executionId: queued.execution.id,
        eventType: 'execution.created',
      },
    },
  })
  assert.equal(afterFirst.status, 'PENDING')
  assert.equal(afterFirst.attempts, 1)
  assert.match(afterFirst.lastError, /Redis connection refused/)
  assert.equal(afterFirst.claimedBy, null)
  assert.ok(afterFirst.availableAt.getTime() > Date.now() - 100)

  // Make event immediately eligible for attempt 2 and attempt 3 (exhaustion)
  await prisma.outboxEvent.update({
    where: { id: afterFirst.id },
    data: { availableAt: new Date(Date.now() - 10) },
  })
  const secondAttempt = await dispatchOutboxBatch({
    dispatcherId: 'test-dispatcher-backoff',
    baseBackoffMs: 500,
    maxBackoffMs: 2000,
    maxAttempts: 3,
    ...scope,
    enqueueExecution: async () => {
      throw new Error('Redis still down')
    },
  })
  assert.equal(secondAttempt.results[0].outcome, 'retry_scheduled')
  assert.equal(secondAttempt.results[0].delayMs, 1000)

  await prisma.outboxEvent.update({
    where: { id: afterFirst.id },
    data: { availableAt: new Date(Date.now() - 10) },
  })
  const thirdAttempt = await dispatchOutboxBatch({
    dispatcherId: 'test-dispatcher-backoff',
    baseBackoffMs: 500,
    maxBackoffMs: 2000,
    maxAttempts: 3,
    ...scope,
    enqueueExecution: async () => {
      throw new Error('Redis permanently unreachable')
    },
  })
  assert.equal(thirdAttempt.results[0].outcome, 'failed_exhausted')

  const execRow = await prisma.execution.findUnique({
    where: { id: queued.execution.id },
    include: { outboxEvents: true, logs: true },
  })
  assert.equal(execRow.status, 'FAILED')
  assert.equal(execRow.outboxEvents[0].status, 'FAILED')
  assert.equal(execRow.outboxEvents[0].attempts, 3)
  assert.ok(execRow.logs.some((l) => /maximum retry attempts/i.test(l.message)))
})

test('concurrent dispatchers claim distinct outbox events without duplicate enqueueing', async () => {
  const execIds = []
  for (let i = 0; i < 6; i += 1) {
    const q = await createQueuedExecution(user.id, workflow.id, { index: i })
    execIds.push(q.execution.id)
    createdExecutionIds.push(q.execution.id)
  }

  const enqueuedIds = []
  const enqueueStub = async (job) => {
    enqueuedIds.push(job.executionId)
    await new Promise((resolve) => setTimeout(resolve, 15))
  }

  await Promise.all([
    dispatchOutboxBatch({
      dispatcherId: 'conc-disp-1',
      batchSize: 6,
      executionIds: execIds,
      enqueueExecution: enqueueStub,
    }),
    dispatchOutboxBatch({
      dispatcherId: 'conc-disp-2',
      batchSize: 6,
      executionIds: execIds,
      enqueueExecution: enqueueStub,
    }),
    dispatchOutboxBatch({
      dispatcherId: 'conc-disp-3',
      batchSize: 6,
      executionIds: execIds,
      enqueueExecution: enqueueStub,
    }),
  ])

  assert.equal(enqueuedIds.length, 6)
  assert.equal(new Set(enqueuedIds).size, 6)
  const outboxRows = await prisma.outboxEvent.findMany({
    where: { executionId: { in: execIds } },
  })
  assert.ok(outboxRows.every((row) => row.status === 'DISPATCHED'))
})

test('stale claim recovery and orphaned PENDING execution reconciliation do not touch RUNNING or terminal executions', async () => {
  const past = new Date(Date.now() - 60_000)

  // 1. Stale CLAIMED event
  const staleExec = await createQueuedExecution(user.id, workflow.id, { kind: 'stale' })
  createdExecutionIds.push(staleExec.execution.id)
  await prisma.outboxEvent.update({
    where: {
      executionId_eventType: {
        executionId: staleExec.execution.id,
        eventType: 'execution.created',
      },
    },
    data: {
      status: 'CLAIMED',
      claimedBy: 'crashed-dispatcher',
      claimedAt: past,
      claimExpiresAt: new Date(Date.now() - 5000),
    },
  })

  // 2. Orphaned PENDING execution with NO outbox event
  const orphanNoOutbox = await prisma.execution.create({
    data: {
      workflowId: workflow.id,
      status: 'PENDING',
      input: { kind: 'orphan-missing' },
      createdAt: past,
    },
  })
  createdExecutionIds.push(orphanNoOutbox.id)

  // 3. Orphaned PENDING execution with FAILED outbox event
  const orphanFailedOutbox = await createQueuedExecution(user.id, workflow.id, { kind: 'orphan-failed' })
  createdExecutionIds.push(orphanFailedOutbox.execution.id)
  await prisma.execution.update({
    where: { id: orphanFailedOutbox.execution.id },
    data: { createdAt: past },
  })
  await prisma.outboxEvent.update({
    where: {
      executionId_eventType: {
        executionId: orphanFailedOutbox.execution.id,
        eventType: 'execution.created',
      },
    },
    data: {
      status: 'FAILED',
      attempts: 5,
      processedAt: past,
    },
  })

  // 4. Valid RUNNING execution and terminal SUCCESS execution (must remain untouched!)
  const runningExec = await prisma.execution.create({
    data: {
      workflowId: workflow.id,
      status: 'RUNNING',
      input: { kind: 'running' },
      createdAt: past,
    },
  })
  createdExecutionIds.push(runningExec.id)
  const successExec = await prisma.execution.create({
    data: {
      workflowId: workflow.id,
      status: 'SUCCESS',
      input: { kind: 'success' },
      completedAt: past,
      createdAt: past,
    },
  })
  createdExecutionIds.push(successExec.id)

  const summary = await reconcileOrphanedExecutions({
    graceMs: 10_000,
    checkQueue: false,
    userId: user.id,
  })
  assert.ok(summary.releasedStale >= 1)
  assert.ok(summary.restoredMissingOutbox >= 1)
  assert.ok(summary.restoredFailedOrCancelled >= 1)

  // Running reconciliation again is idempotent
  const repeatSummary = await reconcileOrphanedExecutions({
    graceMs: 10_000,
    checkQueue: false,
    userId: user.id,
  })
  assert.equal(repeatSummary.releasedStale, 0)
  assert.equal(repeatSummary.restoredMissingOutbox, 0)
  assert.equal(repeatSummary.restoredFailedOrCancelled, 0)

  const staleAfter = await prisma.outboxEvent.findUnique({
    where: {
      executionId_eventType: {
        executionId: staleExec.execution.id,
        eventType: 'execution.created',
      },
    },
  })
  assert.equal(staleAfter.status, 'PENDING')
  assert.equal(staleAfter.claimedBy, null)

  const orphanMissingAfter = await prisma.execution.findUnique({
    where: { id: orphanNoOutbox.id },
    include: { outboxEvents: true, logs: true },
  })
  assert.equal(orphanMissingAfter.outboxEvents.length, 1)
  assert.equal(orphanMissingAfter.outboxEvents[0].status, 'PENDING')
  assert.ok(orphanMissingAfter.logs.some((l) => /created missing outbox/i.test(l.message)))

  const orphanFailedAfter = await prisma.outboxEvent.findUnique({
    where: {
      executionId_eventType: {
        executionId: orphanFailedOutbox.execution.id,
        eventType: 'execution.created',
      },
    },
  })
  assert.equal(orphanFailedAfter.status, 'PENDING')
  assert.equal(orphanFailedAfter.attempts, 0)

  const runningAfter = await prisma.execution.findUnique({
    where: { id: runningExec.id },
    include: { outboxEvents: true },
  })
  assert.equal(runningAfter.status, 'RUNNING')
  assert.equal(runningAfter.outboxEvents.length, 0)

  const successAfter = await prisma.execution.findUnique({
    where: { id: successExec.id },
    include: { outboxEvents: true },
  })
  assert.equal(successAfter.status, 'SUCCESS')
  assert.equal(successAfter.outboxEvents.length, 0)

  // Clean up released stale claims directly via releaseStaleClaims check
  const zeroStale = await releaseStaleClaims({ userId: user.id })
  assert.equal(zeroStale, 0)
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

  const cancelledOutbox = await prisma.outboxEvent.findUnique({
    where: {
      executionId_eventType: {
        executionId: cancelledQueued.execution.id,
        eventType: 'execution.created',
      },
    },
  })
  assert.equal(cancelledOutbox.status, 'CANCELLED')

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
