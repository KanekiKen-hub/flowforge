import {
  cancelExecution,
  createQueuedExecution,
  dispatchQueuedExecution,
  getExecution,
  listExecutions,
} from '../services/execution.service.js'

export async function execute(request, response, next) {
  try {
    const result = await createQueuedExecution(
      request.user.id,
      request.params.id,
      request.body?.input,
      request.headers['idempotency-key'],
    )
    const dispatch = await dispatchQueuedExecution(result, {
      userId: request.user.id,
      workflowId: request.params.id,
    })
    if (!dispatch.queued) {
      response.status(503).json({
        success: false,
        error: {
          message: 'Execution could not be queued.',
          statusCode: 503,
        },
        data: {
          execution: dispatch.execution,
          reused: false,
        },
      })
      return
    }
    response.status(202).json({
      success: true,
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
