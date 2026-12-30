import { randomUUID } from 'node:crypto'
import os from 'node:os'
import { prisma } from '../config/prisma.js'
import { env } from '../config/env.js'
import { ExecutionStatus } from '../execution/executionStatus.js'
import {
  enqueueExecution,
  getQueuedExecutionJob,
} from '../queue/executionQueue.js'
import {
  OutboxEventStatus,
  OutboxEventType,
} from '../queue/outboxConstants.js'
import { failExecutionFromQueue } from './execution.service.js'

const ACTIVE_BULLMQ_STATES = new Set([
  'waiting',
  'active',
  'delayed',
  'prioritized',
  'paused',
  'waiting-children',
])

export function createDispatcherId() {
  return `${os.hostname()}:${process.pid}:${randomUUID().slice(0, 8)}`
}

export function computeOutboxBackoffMs(
  attempts,
  baseBackoffMs = env.outboxBaseBackoffMs,
  maxBackoffMs = env.outboxMaxBackoffMs,
) {
  const exponent = Math.max(0, attempts - 1)
  return Math.min(baseBackoffMs * (2 ** exponent), maxBackoffMs)
}

async function createBestEffortLog(executionId, message, metadata, level = 'WARN') {
  try {
    await prisma.executionLog.create({
      data: {
        executionId,
        level,
        message,
        metadata,
      },
    })
  } catch {
    // Logging should never block outbox recovery.
  }
}

function buildOutboxScopeFilter({ userId, executionIds } = {}) {
  const filter = {}
  if (Array.isArray(executionIds)) {
    filter.executionId = { in: executionIds }
  }
  if (userId) {
    filter.execution = { workflow: { userId } }
  }
  return filter
}

/**
 * Release expired CLAIMED outbox leases back to PENDING so crashed dispatchers
 * do not stall pending work. Safe under concurrent dispatchers via atomic updateMany.
 */
export async function releaseStaleClaims({
  batchSize = env.outboxBatchSize,
  now = new Date(),
  userId,
  executionIds,
} = {}) {
  const scopeFilter = buildOutboxScopeFilter({ userId, executionIds })
  const staleEvents = await prisma.outboxEvent.findMany({
    where: {
      status: OutboxEventStatus.CLAIMED,
      claimExpiresAt: { lt: now },
      ...scopeFilter,
    },
    orderBy: [{ claimExpiresAt: 'asc' }, { id: 'asc' }],
    take: batchSize,
    select: {
      id: true,
      executionId: true,
      claimedBy: true,
    },
  })

  let releasedCount = 0
  for (const stale of staleEvents) {
    const released = await prisma.outboxEvent.updateMany({
      where: {
        id: stale.id,
        status: OutboxEventStatus.CLAIMED,
        claimExpiresAt: { lt: now },
      },
      data: {
        status: OutboxEventStatus.PENDING,
        availableAt: now,
        claimedBy: null,
        claimedAt: null,
        claimExpiresAt: null,
      },
    })
    if (released.count === 1) {
      releasedCount += 1
      await createBestEffortLog(
        stale.executionId,
        'Recovered stale outbox claim.',
        {
          outboxEventId: stale.id,
          previousClaimedBy: stale.claimedBy,
        },
      )
    }
  }

  return releasedCount
}

/**
 * Atomically claim eligible PENDING outbox events using InnoDB row-level locks
 * without holding a MySQL transaction open across Redis calls.
 */
export async function claimPendingOutboxEvents({
  dispatcherId = createDispatcherId(),
  batchSize = env.outboxBatchSize,
  leaseMs = env.outboxClaimLeaseMs,
  now = new Date(),
  userId,
  executionIds,
} = {}) {
  const scopeFilter = buildOutboxScopeFilter({ userId, executionIds })
  const candidates = await prisma.outboxEvent.findMany({
    where: {
      status: OutboxEventStatus.PENDING,
      availableAt: { lte: now },
      ...scopeFilter,
    },
    orderBy: [{ availableAt: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    take: batchSize,
    select: { id: true },
  })

  const claimedEvents = []
  for (const candidate of candidates) {
    const claimTime = new Date()
    const claimExpiresAt = new Date(claimTime.getTime() + leaseMs)
    const claimed = await prisma.outboxEvent.updateMany({
      where: {
        id: candidate.id,
        status: OutboxEventStatus.PENDING,
        availableAt: { lte: claimTime },
      },
      data: {
        status: OutboxEventStatus.CLAIMED,
        claimedBy: dispatcherId,
        claimedAt: claimTime,
        claimExpiresAt,
      },
    })
    if (claimed.count === 1) {
      const event = await prisma.outboxEvent.findUnique({
        where: { id: candidate.id },
      })
      if (event) claimedEvents.push(event)
    }
  }

  return claimedEvents
}

async function markClaimedEventTerminal(eventId, dispatcherId, data) {
  return prisma.outboxEvent.updateMany({
    where: {
      id: eventId,
      status: OutboxEventStatus.CLAIMED,
      claimedBy: dispatcherId,
    },
    data: {
      ...data,
      claimedBy: null,
      claimedAt: null,
      claimExpiresAt: null,
    },
  })
}

/**
 * Dispatch a single claimed outbox event to BullMQ and persist outcome.
 */
export async function dispatchOutboxEvent(event, options = {}) {
  const dispatcherId = options.dispatcherId ?? event.claimedBy
  const baseBackoffMs = options.baseBackoffMs ?? env.outboxBaseBackoffMs
  const maxBackoffMs = options.maxBackoffMs ?? env.outboxMaxBackoffMs
  const maxAttempts = options.maxAttempts ?? env.outboxMaxAttempts
  const enqueue = options.enqueueExecution || enqueueExecution

  const execution = await prisma.execution.findUnique({
    where: { id: event.executionId },
    select: {
      id: true,
      status: true,
      workflowId: true,
      workflow: { select: { userId: true } },
    },
  })

  if (!execution || execution.status === ExecutionStatus.CANCELLED) {
    await markClaimedEventTerminal(event.id, dispatcherId, {
      status: OutboxEventStatus.CANCELLED,
      processedAt: new Date(),
    })
    return { outcome: 'cancelled', eventId: event.id }
  }

  if (execution.status !== ExecutionStatus.PENDING) {
    // Already running or terminal (e.g., dispatcher crashed after queue.add() earlier).
    await markClaimedEventTerminal(event.id, dispatcherId, {
      status: OutboxEventStatus.DISPATCHED,
      processedAt: new Date(),
    })
    return { outcome: 'already_progressed', eventId: event.id }
  }

  const payload =
    event.payload && typeof event.payload === 'object' ? event.payload : {}
  const jobPayload = {
    executionId: payload.executionId || execution.id,
    workflowId: payload.workflowId || execution.workflowId,
    userId: payload.userId || execution.workflow?.userId,
  }

  try {
    await enqueue(jobPayload, options.queueOverride)
    await markClaimedEventTerminal(event.id, dispatcherId, {
      status: OutboxEventStatus.DISPATCHED,
      attempts: event.attempts + 1,
      lastError: null,
      processedAt: new Date(),
    })
    return { outcome: 'dispatched', eventId: event.id }
  } catch (error) {
    const nextAttempts = event.attempts + 1
    const errorMessage = (
      error instanceof Error ? error.message : String(error || 'Queue error')
    ).slice(0, 1000)

    if (maxAttempts > 0 && nextAttempts >= maxAttempts) {
      await prisma.$transaction(async (tx) => {
        await tx.outboxEvent.updateMany({
          where: {
            id: event.id,
            status: OutboxEventStatus.CLAIMED,
            claimedBy: dispatcherId,
          },
          data: {
            status: OutboxEventStatus.FAILED,
            attempts: nextAttempts,
            lastError: errorMessage,
            processedAt: new Date(),
            claimedBy: null,
            claimedAt: null,
            claimExpiresAt: null,
          },
        })
      })
      await failExecutionFromQueue(execution.id, {
        allowedStatuses: [ExecutionStatus.PENDING],
        message: 'Execution could not be queued after maximum retry attempts.',
        metadata: {
          status: ExecutionStatus.FAILED,
          reason: 'outbox_max_attempts',
          attempts: nextAttempts,
        },
        deleteIdempotency: true,
      })
      return {
        outcome: 'failed_exhausted',
        eventId: event.id,
        attempts: nextAttempts,
      }
    }

    const delayMs = computeOutboxBackoffMs(
      nextAttempts,
      baseBackoffMs,
      maxBackoffMs,
    )
    await markClaimedEventTerminal(event.id, dispatcherId, {
      status: OutboxEventStatus.PENDING,
      attempts: nextAttempts,
      lastError: errorMessage,
      availableAt: new Date(Date.now() + delayMs),
    })
    return {
      outcome: 'retry_scheduled',
      eventId: event.id,
      attempts: nextAttempts,
      delayMs,
    }
  }
}

/**
 * Release stale claims, atomically claim eligible outbox events, and dispatch them.
 */
export async function dispatchOutboxBatch(options = {}) {
  const dispatcherId = options.dispatcherId || createDispatcherId()
  const now = options.now || new Date()
  const batchSize = options.batchSize ?? env.outboxBatchSize
  const leaseMs = options.leaseMs ?? env.outboxClaimLeaseMs

  const releasedStale = await releaseStaleClaims({
    batchSize,
    now,
    userId: options.userId,
    executionIds: options.executionIds,
  })
  const claimedEvents = await claimPendingOutboxEvents({
    dispatcherId,
    batchSize,
    leaseMs,
    now,
    userId: options.userId,
    executionIds: options.executionIds,
  })

  const results = []
  for (const event of claimedEvents) {
    results.push(await dispatchOutboxEvent(event, { ...options, dispatcherId }))
  }

  return {
    dispatcherId,
    releasedStale,
    claimedCount: claimedEvents.length,
    results,
  }
}

/**
 * Detect and safely recover orphaned PENDING executions and lost Redis jobs.
 * Never alters valid RUNNING executions or replays terminal executions.
 */
export async function reconcileOrphanedExecutions(options = {}) {
  const now = options.now || new Date()
  const graceMs = options.graceMs ?? env.outboxPendingGraceMs
  const batchSize = options.batchSize ?? env.outboxBatchSize
  const checkQueue = options.checkQueue !== false
  const getJob = options.getQueuedExecutionJob || getQueuedExecutionJob

  const releasedStale = await releaseStaleClaims({
    batchSize,
    now,
    userId: options.userId,
    executionIds: options.executionIds,
  })
  const cutoff = new Date(now.getTime() - graceMs)

  const pendingExecutions = await prisma.execution.findMany({
    where: {
      status: ExecutionStatus.PENDING,
      createdAt: { lte: cutoff },
      ...(Array.isArray(options.executionIds)
        ? { id: { in: options.executionIds } }
        : {}),
      ...(options.userId ? { workflow: { userId: options.userId } } : {}),
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: batchSize,
    include: {
      workflow: { select: { userId: true } },
      outboxEvents: {
        where: { eventType: OutboxEventType.EXECUTION_CREATED },
      },
    },
  })

  let restoredMissingOutbox = 0
  let restoredFailedOrCancelled = 0
  let restoredLostRedisJobs = 0

  for (const execution of pendingExecutions) {
    const existingEvent = execution.outboxEvents[0]

    if (!existingEvent) {
      let createdMissing = false
      try {
        await prisma.$transaction(async (tx) => {
          const fresh = await tx.execution.findUnique({
            where: { id: execution.id },
            select: { status: true },
          })
          if (fresh?.status !== ExecutionStatus.PENDING) return
          await tx.outboxEvent.create({
            data: {
              eventType: OutboxEventType.EXECUTION_CREATED,
              executionId: execution.id,
              payload: {
                executionId: execution.id,
                workflowId: execution.workflowId,
                userId: execution.workflow.userId,
              },
              status: OutboxEventStatus.PENDING,
              availableAt: now,
            },
          })
          await tx.executionLog.create({
            data: {
              executionId: execution.id,
              level: 'WARN',
              message:
                'Reconciliation created missing outbox event for pending execution.',
              metadata: { reason: 'missing_outbox_event' },
            },
          })
          createdMissing = true
        })
      } catch (error) {
        if (error?.code !== 'P2002') throw error
      }
      if (createdMissing) restoredMissingOutbox += 1
      continue
    }

    if (
      existingEvent.status === OutboxEventStatus.FAILED ||
      existingEvent.status === OutboxEventStatus.CANCELLED
    ) {
      let restored = false
      await prisma.$transaction(async (tx) => {
        const fresh = await tx.execution.findUnique({
          where: { id: execution.id },
          select: { status: true },
        })
        if (fresh?.status !== ExecutionStatus.PENDING) return
        const updated = await tx.outboxEvent.updateMany({
          where: {
            id: existingEvent.id,
            status: existingEvent.status,
          },
          data: {
            status: OutboxEventStatus.PENDING,
            attempts: 0,
            availableAt: now,
            processedAt: null,
            claimedBy: null,
            claimedAt: null,
            claimExpiresAt: null,
          },
        })
        if (updated.count === 1) {
          await tx.executionLog.create({
            data: {
              executionId: execution.id,
              level: 'WARN',
              message:
                'Reconciliation restored outbox dispatch eligibility for pending execution.',
              metadata: {
                outboxEventId: existingEvent.id,
                previousOutboxStatus: existingEvent.status,
              },
            },
          })
          restored = true
        }
      })
      if (restored) restoredFailedOrCancelled += 1
      continue
    }

    if (
      checkQueue &&
      existingEvent.status === OutboxEventStatus.DISPATCHED &&
      existingEvent.processedAt &&
      existingEvent.processedAt <= cutoff
    ) {
      let job
      try {
        job = await getJob(execution.id, options.queueOverride)
      } catch {
        // Redis is unreachable; skip resetting DISPATCHED events until Redis returns.
        continue
      }

      if (job) {
        let state = null
        try {
          state = await job.getState()
        } catch {
          continue
        }
        if (ACTIVE_BULLMQ_STATES.has(state)) {
          continue
        }
        // Job is already completed/failed in Redis while Execution stayed PENDING.
        try {
          await job.remove()
        } catch {
          // Proceed carefully; if removal fails, reset still guards DB status.
        }
      }

      let requeued = false
      await prisma.$transaction(async (tx) => {
        const fresh = await tx.execution.findUnique({
          where: { id: execution.id },
          select: { status: true },
        })
        if (fresh?.status !== ExecutionStatus.PENDING) return
        const updated = await tx.outboxEvent.updateMany({
          where: {
            id: existingEvent.id,
            status: OutboxEventStatus.DISPATCHED,
          },
          data: {
            status: OutboxEventStatus.PENDING,
            attempts: 0,
            availableAt: now,
            processedAt: null,
            claimedBy: null,
            claimedAt: null,
            claimExpiresAt: null,
          },
        })
        if (updated.count === 1) {
          await tx.executionLog.create({
            data: {
              executionId: execution.id,
              level: 'WARN',
              message:
                'Reconciliation restored pending execution missing from Redis queue.',
              metadata: {
                outboxEventId: existingEvent.id,
                reason: job ? 'stale_queue_job' : 'missing_queue_job',
              },
            },
          })
          requeued = true
        }
      })
      if (requeued) restoredLostRedisJobs += 1
    }
  }

  return {
    releasedStale,
    restoredMissingOutbox,
    restoredFailedOrCancelled,
    restoredLostRedisJobs,
  }
}
