import { prisma } from '../config/prisma.js'
import { env } from '../config/env.js'

export async function getHealthStatus() {
  const timestamp = new Date().toISOString()
  let databaseStatus = 'not_configured'

  if (env.databaseUrl) {
    try {
      await prisma.$queryRaw`SELECT 1`
      databaseStatus = 'connected'
    } catch (error) {
      console.error(
        'Database health check failed:',
        error instanceof Error ? error.name : 'Unknown database error',
      )
      databaseStatus = 'unavailable'
    }
  }

  const databaseHealthy =
    databaseStatus === 'connected'

  return {
    success: databaseHealthy,
    applicationName: 'FlowForge',
    status: databaseHealthy ? 'running' : 'degraded',
    serverStatus: 'running',
    databaseStatus,
    timestamp,
  }
}
