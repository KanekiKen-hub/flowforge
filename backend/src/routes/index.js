import { Router } from 'express'
import healthRoutes from './health.routes.js'
import authRoutes from './auth.routes.js'
import workflowRoutes from './workflow.routes.js'
import executionRoutes from './execution.routes.js'
import webhookRoutes from './webhook.routes.js'
import publicWebhookRoutes from './publicWebhook.routes.js'
import credentialRoutes from './credential.routes.js'

const apiRoutes = Router()

apiRoutes.use('/health', healthRoutes)
apiRoutes.use('/auth', authRoutes)
apiRoutes.use('/credentials', credentialRoutes)
apiRoutes.use('/workflows', workflowRoutes)
apiRoutes.use('/executions', executionRoutes)
apiRoutes.use('/workflows', webhookRoutes)
apiRoutes.use('/webhooks', publicWebhookRoutes)

export default apiRoutes
