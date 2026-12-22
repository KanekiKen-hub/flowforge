import app from './app.js'
import { env } from './config/env.js'
import { prisma } from './config/prisma.js'
import { closeExecutionQueue } from './queue/executionQueue.js'
import { closeCancellationBus } from './queue/cancellationBus.js'

const server = app.listen(env.port, () => {
  console.log(
    `FlowForge API listening on http://localhost:${env.port} (${env.nodeEnvironment})`,
  )
})

server.on('error', (error) => {
  console.error('Failed to start FlowForge API:', error.message)
  process.exitCode = 1
})

let shuttingDown = false
async function shutdown(signal) {
  if (shuttingDown) return
  shuttingDown = true
  console.log(`FlowForge API stopping (${signal})`)
  await new Promise((resolve) => {
    server.close(() => resolve())
  })
  await closeCancellationBus()
  await closeExecutionQueue()
  await prisma.$disconnect()
  process.exit(0)
}

process.once('SIGINT', () => shutdown('SIGINT'))
process.once('SIGTERM', () => shutdown('SIGTERM'))
