import {
  cancelExecution,
  executeWorkflow,
  getExecution,
  listExecutions,
} from '../services/execution.service.js'

export async function execute(request, response, next) {
  try {
    const result = await executeWorkflow(
      request.user.id,
      request.params.id,
      request.body?.input,
      request.headers['idempotency-key'],
    )
    const statusCode =
      result.execution.status === 'FAILED' ? 422 : 200
    response.status(statusCode).json({
      success: result.execution.status === 'SUCCESS',
      data: result,
    })
  } catch (error) {
    next(error)
  }
}

export async function list(request, response, next) {
  try {
    const result = await listExecutions(request.user.id, request.query)
    response.status(200).json({ success: true, data: result })
  } catch (error) {
    next(error)
  }
}

export async function getOne(request, response, next) {
  try {
    const execution = await getExecution(
      request.user.id,
      request.params.id,
    )
    response.status(200).json({ success: true, data: { execution } })
  } catch (error) {
    next(error)
  }
}

export async function cancel(request, response, next) {
  try {
    const execution = await cancelExecution(
      request.user.id,
      request.params.id,
    )
    response.status(200).json({
      success: true,
      data: { execution },
    })
  } catch (error) {
    next(error)
  }
}
