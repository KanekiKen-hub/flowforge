import { env } from '../config/env.js'
import {
  createDispatcherId,
  dispatchOutboxBatch,
  reconcileOrphanedExecutions,
} from '../services/outbox.service.js'

/**
 * Create a standalone non-overlapping outbox dispatcher & reconciliation runner.
 */
export function createOutboxDispatcher(options = {}) {
  const dispatcherId = options.dispatcherId || createDispatcherId()
  const pollIntervalMs = options.pollIntervalMs ?? env.outboxPollIntervalMs
  const reconcileIntervalMs =
    options.reconcileIntervalMs ?? env.outboxReconcileIntervalMs
  const batchSize = options.batchSize ?? env.outboxBatchSize
  const leaseMs = options.leaseMs ?? env.outboxClaimLeaseMs
  const graceMs = options.graceMs ?? env.outboxPendingGraceMs

  let stopped = false
  let started = false
  let pollTimer = null
  let reconcileTimer = null
  let activeDispatch = null
  let activeReconcile = null

  async function runDispatchOnce() {
    if (activeDispatch) return activeDispatch
    activeDispatch = dispatchOutboxBatch({
      dispatcherId,
      batchSize,
      leaseMs,
      userId: options.userId,
      executionIds: options.executionIds,
      baseBackoffMs: options.baseBackoffMs,
      maxBackoffMs: options.maxBackoffMs,
      maxAttempts: options.maxAttempts,
      queueOverride: options.queueOverride,
      enqueueExecution: options.enqueueExecution,
    }).finally(() => {
      activeDispatch = null
    })
    return activeDispatch
  }

  async function runReconcileOnce() {
    if (activeReconcile) return activeReconcile
    activeReconcile = reconcileOrphanedExecutions({
      batchSize,
      graceMs,
      userId: options.userId,
      executionIds: options.executionIds,
      checkQueue: options.checkQueue,
      queueOverride: options.queueOverride,
      getQueuedExecutionJob: options.getQueuedExecutionJob,
    }).finally(() => {
      activeReconcile = null
    })
    return activeReconcile
  }

  function schedulePoll(delayMs = pollIntervalMs) {
    if (stopped) return
    pollTimer = setTimeout(async () => {
      if (stopped) return
      try {
        await runDispatchOnce()
      } catch (error) {
        if (env.nodeEnvironment !== 'test') {
          console.error(
            `[OutboxDispatcher:${dispatcherId}] Dispatch error:`,
            error instanceof Error ? error.message : error,
          )
        }
      }
      schedulePoll(pollIntervalMs)
    }, delayMs)
  }

  function scheduleReconcile(delayMs = reconcileIntervalMs) {
    if (stopped) return
    reconcileTimer = setTimeout(async () => {
      if (stopped) return
      try {
        await runReconcileOnce()
      } catch (error) {
        if (env.nodeEnvironment !== 'test') {
          console.error(
            `[OutboxDispatcher:${dispatcherId}] Reconcile error:`,
            error instanceof Error ? error.message : error,
          )
        }
      }
      scheduleReconcile(reconcileIntervalMs)
    }, delayMs)
  }

  async function start() {
    if (started) return
    started = true
    stopped = false
    try {
      await runReconcileOnce()
    } catch (error) {
      if (env.nodeEnvironment !== 'test') {
        console.error(
          `[OutboxDispatcher:${dispatcherId}] Initial reconcile error:`,
          error instanceof Error ? error.message : error,
        )
      }
    }
    if (stopped) return
    try {
      await runDispatchOnce()
    } catch (error) {
      if (env.nodeEnvironment !== 'test') {
        console.error(
          `[OutboxDispatcher:${dispatcherId}] Initial dispatch error:`,
          error instanceof Error ? error.message : error,
        )
      }
    }
    if (stopped) return
    schedulePoll()
    scheduleReconcile()
  }

  async function stop() {
    stopped = true
    if (pollTimer) {
      clearTimeout(pollTimer)
      pollTimer = null
    }
    if (reconcileTimer) {
      clearTimeout(reconcileTimer)
      reconcileTimer = null
    }
    await Promise.allSettled([
      activeDispatch || Promise.resolve(),
      activeReconcile || Promise.resolve(),
    ])
    started = false
  }

  return {
    dispatcherId,
    start,
    stop,
    runDispatchOnce,
    runReconcileOnce,
  }
}
