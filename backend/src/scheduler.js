import { env } from './config/env.js'
import { prisma } from './config/prisma.js'
import { processDueSchedules } from './services/workflowSchedule.service.js'

let stopping = false
let activeTick = null

async function shutdown(signal) {
  if (stopping) return
  stopping = true
  console.log(`FlowForge scheduler stopping (${signal})`)
  if (activeTick) await activeTick
  await prisma.$disconnect()
  process.exit(0)
}

process.once('SIGINT', () => shutdown('SIGINT'))
process.once('SIGTERM', () => shutdown('SIGTERM'))

console.log('FlowForge scheduler started')
while (!stopping) {
  try {
    activeTick = processDueSchedules({ batchSize: env.schedulerBatchSize })
    const results = await activeTick
    const created = results.filter((result) => result.outcome === 'created')
    if (created.length > 0) {
      console.log(`Scheduled ${created.length} workflow execution(s).`)
    }
  } catch (error) {
    console.error(
      'Workflow scheduler tick failed:',
      error instanceof Error ? error.message : error,
    )
  } finally {
    activeTick = null
  }
  if (!stopping) {
    await new Promise((resolve) =>
      setTimeout(resolve, env.schedulerPollIntervalMs),
    )
  }
}
