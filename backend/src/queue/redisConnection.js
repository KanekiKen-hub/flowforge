import IORedis from 'ioredis'
import { env } from '../config/env.js'

function attachRedisErrorHandler(client, label) {
  client.on('error', (error) => {
    if (env.nodeEnvironment === 'test') return
    const message = error instanceof Error ? error.message : String(error)
    console.error(`[Redis:${label}] ${message}`)
  })
}

/**
 * Create an ioredis client configured for either blocking BullMQ workers
 * (`fastFail: false`) or non-blocking producers/commands (`fastFail: true`).
 */
export function createRedisConnection(options = {}) {
  const fastFail = Boolean(options.fastFail)
  const label = options.label || (fastFail ? 'producer' : 'worker')
  const client = new IORedis(env.redisUrl, {
    maxRetriesPerRequest: fastFail ? 1 : null,
    enableOfflineQueue: fastFail ? false : true,
    connectTimeout: options.connectTimeout ?? 2000,
    enableReadyCheck: false,
    retryStrategy: (times) => Math.min(times * 500, 5000),
  })
  attachRedisErrorHandler(client, label)
  return client
}

/**
 * Wait up to `timeoutMs` for an ioredis client to reach `ready` status.
 * Rejects without aborting ioredis's background reconnection loop.
 */
export function waitForRedisReady(client, timeoutMs = 2500) {
  if (!client) {
    return Promise.reject(new Error('Redis client is not initialized.'))
  }
  if (client.status === 'ready') {
    return Promise.resolve()
  }
  if (client.status === 'end') {
    return Promise.reject(new Error('Redis connection is closed.'))
  }

  return new Promise((resolve, reject) => {
    let settled = false
    let timer

    const cleanup = () => {
      clearTimeout(timer)
      client.off('ready', onReady)
      client.off('end', onEnd)
    }

    const onReady = () => {
      if (settled) return
      settled = true
      cleanup()
      resolve()
    }

    const onEnd = () => {
      if (settled) return
      settled = true
      cleanup()
      reject(new Error('Redis connection closed before becoming ready.'))
    }

    timer = setTimeout(() => {
      if (settled) return
      settled = true
      cleanup()
      reject(new Error('Redis connection timed out.'))
    }, timeoutMs)

    client.on('ready', onReady)
    client.on('end', onEnd)
  })
}

/**
 * Gracefully quit a Redis connection, falling back to `disconnect()`
 * if Redis is unreachable or `quit()` exceeds `timeoutMs`.
 */
export async function closeRedisConnection(client, timeoutMs = 1500) {
  if (!client || client.status === 'end') return
  if (['wait', 'reconnecting', 'connecting', 'close'].includes(client.status)) {
    client.disconnect()
    return
  }

  try {
    await Promise.race([
      client.quit(),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Redis quit timeout')), timeoutMs),
      ),
    ])
  } catch {
    client.disconnect()
  }
}
