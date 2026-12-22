import { createExecutionWorker } from './queue/executionWorker.js'
import { prisma } from './config/prisma.js'
import { closeExecutionQueue } from './queue/executionQueue.js'
import { closeCancellationBus } from './queue/cancellationBus.js'
import { closeRedisConnection } from './queue/redisConnection.js'

const { worker, connection } = createExecutionWorker()

let shuttingDown = false
async function shutdown(signal) {
  if (shuttingDown) return
  shuttingDown = true
  console.log(`FlowForge worker stopping (${signal})`)
  try {
    await worker.close()
  } catch (error) {
    console.error(
      'Error stopping FlowForge worker:',
      error instanceof Error ? error.message : error,
    )
  }
  await closeCancellationBus()
  await closeRedisConnection(connection)
  await closeExecutionQueue()
  await prisma.$disconnect()
  process.exit(0)
}

process.once('SIGINT', () => shutdown('SIGINT'))
process.once('SIGTERM', () => shutdown('SIGTERM'))
console.log('FlowForge execution worker started')
