import { Router } from 'express'
import { requireAuth } from '../middleware/auth.middleware.js'
import {
  cancel,
  getOne,
  list,
} from '../controllers/execution.controller.js'

const executionRoutes = Router()

executionRoutes.use(requireAuth)
executionRoutes.get('/', list)
executionRoutes.post('/:id/cancel', cancel)
executionRoutes.get('/:id', getOne)

export default executionRoutes
