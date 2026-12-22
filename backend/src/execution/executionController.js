const activeControllers = new Map()

export function registerExecutionController(executionId) {
  const controller = new AbortController()
  activeControllers.set(executionId, controller)
  return controller
}

export function cancelActiveExecution(executionId) {
  const controller = activeControllers.get(executionId)
  if (!controller) return false
  controller.abort()
  return true
}

export function unregisterExecutionController(executionId) {
  activeControllers.delete(executionId)
}
