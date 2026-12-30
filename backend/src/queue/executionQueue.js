import { Queue } from 'bullmq'
import { env } from '../config/env.js'
import {
  closeRedisConnection,
  createRedisConnection,
  waitForRedisReady,
} from './redisConnection.js'

let queue
let queueConnection

export function executionJobId(executionId) {
  return `execution-${executionId}`
}

export function getExecutionQueue() {
  if (!queue) {
    queueConnection = createRedisConnection({
      fastFail: true,
      label: 'queue',
    })
    queue = new Queue(env.executionQueueName, {
      connection: queueConnection,
      defaultJobOptions: {
        attempts: 1,
        removeOnComplete: 100,
        removeOnFail: 100,
      },
    })
    queue.on('error', (error) => {
      if (env.nodeEnvironment === 'test') return
      const message = error instanceof Error ? error.message : String(error)
      console.error(`[BullMQ:queue] ${message}`)
    })
  }
  return queue
}

export async function closeExecutionQueue() {
  if (queue) {
    try {
      await queue.close()
    } catch {
      // Fall through to force-closing the underlying Redis connection.
    }
  }
  await closeRedisConnection(queueConnection)
  queue = null
  queueConnection = null
}

export async function enqueueExecution(job, queueOverride) {
  const targetQueue = queueOverride || getExecutionQueue()
  if (!queueOverride) {
    await waitForRedisReady(queueConnection, 2500)
  }
  return targetQueue.add('execute-workflow', job, {
    jobId: executionJobId(job.executionId),
  })
}

/**
 * Inspect whether a deterministic BullMQ job currently exists in Redis.
 * Throws if Redis is unreachable so callers do not confuse outage with a lost job.
 */
export async function getQueuedExecutionJob(executionId, queueOverride) {
  const targetQueue = queueOverride || getExecutionQueue()
  if (!queueOverride) {
    await waitForRedisReady(queueConnection, 2000)
  }
  return targetQueue.getJob(executionJobId(executionId))
}
