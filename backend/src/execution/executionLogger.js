export function createExecutionLogger(executionId) {
  const logs = []

  return {
    log(message, data) {
      logs.push({
        executionId,
        timestamp: new Date().toISOString(),
        message,
        ...(data === undefined ? {} : { data }),
      })
    },
    toJSON() {
      return logs
    },
  }
}
