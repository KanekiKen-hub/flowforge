import { createOutboxDispatcher } from './queue/outboxDispatcher.js'
import { closeExecutionQueue } from './queue/executionQueue.js'
import { prisma } from './config/prisma.js'

const dispatcher = createOutboxDispatcher()

let shuttingDown = false
async function shutdown(signal) {
  if (shuttingDown) return
  shuttingDown = true
  console.log(`FlowForge outbox dispatcher stopping (${signal})`)
  try {
    await dispatcher.stop()
  } catch (error) {
    console.error(
      'Error stopping outbox dispatcher:',
      error instanceof Error ? error.message : error,
    )
  }
  await closeExecutionQueue()
  await prisma.$disconnect()
  process.exit(0)
}

process.once('SIGINT', () => shutdown('SIGINT'))
process.once('SIGTERM', () => shutdown('SIGTERM'))

await dispatcher.start()
console.log(
  `FlowForge outbox dispatcher started (${dispatcher.dispatcherId})`,
)
