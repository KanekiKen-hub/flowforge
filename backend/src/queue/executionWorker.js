import { Worker } from 'bullmq'
import { env } from '../config/env.js'
import { prisma } from '../config/prisma.js'
import { ExecutionStatus } from '../execution/executionStatus.js'
import {
  executeExistingExecution,
  failExecutionFromQueue,
} from '../services/execution.service.js'
import { createRedisConnection } from './redisConnection.js'

export function createExecutionWorker() {
  const connection = createRedisConnection({
    fastFail: false,
    label: 'worker',
  })
  const worker = new Worker(
    env.executionQueueName,
    async (job) => {
      const { executionId, workflowId, userId } = job.data || {}
      if (!executionId || !workflowId || !userId) {
        throw new Error('Execution job is missing required identifiers.')
      }

      const claimed = await prisma.execution.updateMany({
        where: {
          id: executionId,
          workflowId,
          status: ExecutionStatus.PENDING,
          workflow: { userId },
        },
        data: {
          status: ExecutionStatus.RUNNING,
          startedAt: new Date(),
        },
      })

      if (claimed.count === 0) {
        const execution = await prisma.execution.findFirst({
          where: { id: executionId, workflowId, workflow: { userId } },
          select: { status: true },
        })
        if (!execution) {
          return { executionId, skipped: true, reason: 'not_found' }
        }
        if (execution.status === ExecutionStatus.RUNNING &&
          (job.stalledCounter ?? 0) > 0) {
          await failExecutionFromQueue(executionId, {
            allowedStatuses: [ExecutionStatus.RUNNING],
            message: 'Execution interrupted because the worker stopped unexpectedly.',
            metadata: { status: ExecutionStatus.FAILED, reason: 'worker_stalled' },
          })
          return { executionId, recoveredAsFailed: true }
        }
        return { executionId, skipped: true, reason: execution.status }
      }

      return executeExistingExecution(userId, workflowId, executionId, {
        alreadyClaimed: true,
      })
    },
    {
      connection,
      concurrency: env.workerConcurrency,
    },
  )

  worker.on('error', (error) => {
    if (env.nodeEnvironment === 'test') return
    const message = error instanceof Error ? error.message : String(error)
    console.error(`[BullMQ:worker] ${message}`)
  })

  worker.on('failed', async (job, error) => {
    if (!job?.data?.executionId) return
    const message =
      error instanceof Error && error.message
        ? error.message.slice(0, 191)
        : 'Execution worker failed.'
    try {
      await failExecutionFromQueue(job.data.executionId, {
        allowedStatuses: [ExecutionStatus.PENDING, ExecutionStatus.RUNNING],
        message,
        metadata: { status: ExecutionStatus.FAILED, reason: 'worker_failed' },
      })
    } catch (handlerError) {
      console.error(
        'Failed to persist worker failure state:',
        handlerError instanceof Error ? handlerError.message : handlerError,
      )
    }
  })

  return { worker, connection }
}
