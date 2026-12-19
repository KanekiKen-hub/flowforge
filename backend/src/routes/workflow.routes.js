import { Router } from 'express'
import { requireAuth } from '../middleware/auth.middleware.js'
import {
  create,
  getOne,
  list,
  remove,
  saveDefinition,
  update,
} from '../controllers/workflow.controller.js'
import { execute } from '../controllers/execution.controller.js'

const workflowRoutes = Router()

workflowRoutes.use(requireAuth)
workflowRoutes.post('/', create)
workflowRoutes.get('/', list)
workflowRoutes.get('/:id', getOne)
workflowRoutes.patch('/:id', update)
workflowRoutes.put('/:id/definition', saveDefinition)
workflowRoutes.post('/:id/execute', execute)
workflowRoutes.delete('/:id', remove)

export default workflowRoutes
