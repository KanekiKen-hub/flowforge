import { Router } from 'express'
import healthRoutes from './health.routes.js'
import authRoutes from './auth.routes.js'
import workflowRoutes from './workflow.routes.js'
import executionRoutes from './execution.routes.js'

const apiRoutes = Router()

apiRoutes.use('/health', healthRoutes)
apiRoutes.use('/auth', authRoutes)
apiRoutes.use('/workflows', workflowRoutes)
apiRoutes.use('/executions', executionRoutes)

export default apiRoutes
