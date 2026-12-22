import {
  closeRedisConnection,
  createRedisConnection,
  waitForRedisReady,
} from './redisConnection.js'

const CANCEL_CHANNEL = 'flowforge:execution-cancel'
const CANCEL_KEY_PREFIX = 'flowforge:execution-cancel:'

let publisherClient = null
let readerClient = null
let subscriberClient = null
let subscriberReadyPromise = null
const activeListeners = new Map()

function getPublisherClient() {
  if (!publisherClient || publisherClient.status === 'end') {
    publisherClient = createRedisConnection({
      fastFail: true,
      label: 'cancel-pub',
    })
  }
  return publisherClient
}

function getReaderClient() {
  if (!readerClient || readerClient.status === 'end') {
    readerClient = createRedisConnection({
      fastFail: true,
      label: 'cancel-read',
    })
  }
  return readerClient
}

function ensureSubscriber() {
  if (!subscriberClient || subscriberClient.status === 'end') {
    subscriberClient = createRedisConnection({
      fastFail: false,
      label: 'cancel-sub',
    })
    subscriberClient.on('message', (channel, executionId) => {
      if (channel !== CANCEL_CHANNEL) return
      const callbacks = activeListeners.get(executionId)
      if (!callbacks) return
      for (const callback of callbacks) {
        try {
          callback()
        } catch {
          // Listener errors should not break other cancellation handlers.
        }
      }
    })
    subscriberReadyPromise = subscriberClient
      .subscribe(CANCEL_CHANNEL)
      .catch(() => {})
  }
  return subscriberReadyPromise
}

/**
 * Best-effort Redis signal for cross-process execution cancellation.
 * MySQL remains authoritative, so Redis failures do not fail cancellation.
 */
export async function publishExecutionCancellation(executionId) {
  const client = getPublisherClient()
  await waitForRedisReady(client, 1000)
  await Promise.all([
    client.set(`${CANCEL_KEY_PREFIX}${executionId}`, '1', 'EX', 86400),
    client.publish(CANCEL_CHANNEL, executionId),
  ])
}

/**
 * Subscribe to cross-process cancellation signals for an execution using
 * Redis Pub/Sub + initial key check + bounded MySQL fallback polling.
 */
export function subscribeExecutionCancellation(
  executionId,
  onCancel,
  checkDatabaseStatus,
  options = {},
) {
  const pollIntervalMs = options.pollIntervalMs ?? 400
  const useRedis = options.useRedis !== false
  let stopped = false
  let pollTimer = null

  const triggerCancel = () => {
    if (stopped) return
    stopped = true
    if (pollTimer) {
      clearTimeout(pollTimer)
      pollTimer = null
    }
    onCancel()
  }

  let listeners = activeListeners.get(executionId)
  if (!listeners) {
    listeners = new Set()
    activeListeners.set(executionId, listeners)
  }
  listeners.add(triggerCancel)

  if (useRedis) {
    ensureSubscriber()
    const reader = getReaderClient()
    if (reader.status === 'ready') {
      reader
        .get(`${CANCEL_KEY_PREFIX}${executionId}`)
        .then((value) => {
          if (value === '1') triggerCancel()
        })
        .catch(() => {})
    }
  }

  const schedulePoll = () => {
    if (stopped) return
    pollTimer = setTimeout(async () => {
      if (stopped) return
      try {
        if (useRedis) {
          const reader = getReaderClient()
          if (reader.status === 'ready') {
            const cancelled = await reader.get(
              `${CANCEL_KEY_PREFIX}${executionId}`,
            )
            if (cancelled === '1') {
              triggerCancel()
              return
            }
          }
        }
        if (typeof checkDatabaseStatus === 'function') {
          const isCancelled = await checkDatabaseStatus()
          if (isCancelled) {
            triggerCancel()
            return
          }
        }
      } catch {
        // Polling retries until stopped; MySQL remains authoritative.
      }
      schedulePoll()
    }, pollIntervalMs)
  }

  schedulePoll()

  return {
    async checkNow() {
      if (stopped) return false
      if (useRedis) {
        try {
          const reader = getReaderClient()
          await waitForRedisReady(reader, 500)
          const cancelled = await reader.get(`${CANCEL_KEY_PREFIX}${executionId}`)
          if (cancelled === '1') {
            triggerCancel()
            return true
          }
        } catch {
          // Fall back to database check below.
        }
      }
      if (typeof checkDatabaseStatus === 'function') {
        const isCancelled = await checkDatabaseStatus()
        if (isCancelled) {
          triggerCancel()
          return true
        }
      }
      return false
    },
    unsubscribe() {
      stopped = true
      if (pollTimer) {
        clearTimeout(pollTimer)
        pollTimer = null
      }
      const set = activeListeners.get(executionId)
      if (set) {
        set.delete(triggerCancel)
        if (set.size === 0) activeListeners.delete(executionId)
      }
    },
  }
}

/**
 * Close all shared cancellation Redis connections cleanly during shutdown.
 */
export async function closeCancellationBus() {
  activeListeners.clear()
  const clients = [publisherClient, readerClient, subscriberClient]
  publisherClient = null
  readerClient = null
  subscriberClient = null
  subscriberReadyPromise = null
  await Promise.all(clients.map((client) => closeRedisConnection(client)))
}
