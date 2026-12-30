export const OutboxEventType = Object.freeze({
  EXECUTION_CREATED: 'execution.created',
})

export const OutboxEventStatus = Object.freeze({
  PENDING: 'PENDING',
  CLAIMED: 'CLAIMED',
  DISPATCHED: 'DISPATCHED',
  FAILED: 'FAILED',
  CANCELLED: 'CANCELLED',
})
