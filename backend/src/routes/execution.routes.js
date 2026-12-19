import { Router } from 'express'
import { requireAuth } from '../middleware/auth.middleware.js'
import {
  getOne,
  list,
} from '../controllers/execution.controller.js'

const executionRoutes = Router()

executionRoutes.use(requireAuth)
executionRoutes.get('/', list)
executionRoutes.get('/:id', getOne)

export default executionRoutes
