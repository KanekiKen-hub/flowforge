import { getHealthStatus } from '../services/health.service.js'

export async function getHealth(_request, response, next) {
  try {
    const health = await getHealthStatus()
    const statusCode = health.success ? 200 : 503
    response.status(statusCode).json(health)
  } catch (error) {
    next(error)
  }
}
