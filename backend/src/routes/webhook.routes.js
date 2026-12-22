import { Router } from 'express'
import { requireAuth } from '../middleware/auth.middleware.js'
import {
  disable,
  enable,
  getWebhook,
} from '../controllers/webhook.controller.js'

const webhookRoutes = Router()

webhookRoutes.use(requireAuth)
webhookRoutes.get('/:id/webhook', getWebhook)
webhookRoutes.post('/:id/webhook/enable', enable)
webhookRoutes.post('/:id/webhook/disable', disable)

export default webhookRoutes
