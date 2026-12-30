import { Router } from 'express'
import { requireAuth } from '../middleware/auth.middleware.js'
import {
  create,
  getOne,
  list,
  providers,
  remove,
  update,
} from '../controllers/credential.controller.js'

const credentialRoutes = Router()

credentialRoutes.use(requireAuth)
credentialRoutes.get('/providers', providers)
credentialRoutes.get('/', list)
credentialRoutes.post('/', create)
credentialRoutes.get('/:id', getOne)
credentialRoutes.put('/:id', update)
credentialRoutes.delete('/:id', remove)

export default credentialRoutes
