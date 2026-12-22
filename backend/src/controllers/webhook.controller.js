import {
  disableWebhook,
  enableWebhook,
  getWebhookConfiguration,
  receiveWebhook,
} from '../services/webhook.service.js'

export async function getWebhook(request, response, next) {
  try {
    const configuration = await getWebhookConfiguration(
      request.user.id,
      request.params.id,
      request,
    )
    response.status(200).json({ success: true, data: { webhook: configuration } })
  } catch (error) {
    next(error)
  }
}

export async function enable(request, response, next) {
  try {
    const configuration = await enableWebhook(
      request.user.id,
      request.params.id,
      request,
    )
    response.status(200).json({ success: true, data: { webhook: configuration } })
  } catch (error) {
    next(error)
  }
}

export async function disable(request, response, next) {
  try {
    const webhook = await disableWebhook(request.user.id, request.params.id)
    response.status(200).json({
      success: true,
      data: {
        webhook: {
          workflowId: webhook.id,
          webhookId: webhook.webhookId,
          webhookEnabled: false,
          webhookCreatedAt: webhook.webhookCreatedAt,
          webhookUrl: null,
        },
      },
    })
  } catch (error) {
    next(error)
  }
}

export async function receive(request, response, next) {
  try {
    const result = await receiveWebhook(request.params.webhookId, request.body)
    const failed = result.execution.status === 'FAILED'
    response.status(failed ? 422 : 202).json({
      success: !failed,
      data: {
        executionId: result.execution.id,
        status: result.execution.status,
      },
    })
  } catch (error) {
    next(error)
  }
}
