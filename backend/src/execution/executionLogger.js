export function createExecutionLogger(prisma, executionId) {
  const logs = []

  return {
    async log(message, { level = 'INFO', nodeId = null, metadata } = {}) {
      try {
        const log = await prisma.executionLog.create({
          data: {
            executionId,
            nodeId,
            level,
            message,
            metadata: metadata ?? undefined,
          },
        })
        logs.push({
          id: log.id,
          executionId: log.executionId,
          nodeId: log.nodeId,
          level: log.level,
          message: log.message,
          metadata: log.metadata,
          createdAt: log.createdAt,
          timestamp: new Date().toISOString(),
        })
      } catch {
        logs.push({
          executionId,
          nodeId,
          level,
          message,
          metadata,
          timestamp: new Date().toISOString(),
        })
      }
    },
    toJSON() {
      return logs
    },
  }
}
