import { Router } from 'express'
import { createHttpError } from '../utils/httpError.js'
import { receive } from '../controllers/webhook.controller.js'

const publicWebhookRoutes = Router()
const requestBuckets = new Map()

function webhookRateLimit(request, response, next) {
  const key = request.ip || 'unknown'
  const now = Date.now()
  const windowMs = 60_000
  const limit = 60
  const bucket = requestBuckets.get(key)

  if (!bucket || now - bucket.startedAt >= windowMs) {
    requestBuckets.set(key, { startedAt: now, count: 1 })
    return next()
  }

  if (bucket.count >= limit) {
    return next(createHttpError(429, 'Too many webhook requests.'))
  }
  bucket.count += 1
  return next()
}

publicWebhookRoutes.post('/:webhookId',
  webhookRateLimit,
  (request, _response, next) => {
    if (!request.is('application/json')) {
      return next(createHttpError(415, 'Content-Type must be application/json.'))
    }
    return next()
  },
  receive,
)

export default publicWebhookRoutes
