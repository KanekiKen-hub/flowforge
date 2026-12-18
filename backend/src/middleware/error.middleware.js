import { env } from '../config/env.js'

export function errorMiddleware(error, _request, response, _next) {
  const statusCode =
    Number.isInteger(error.statusCode) &&
    error.statusCode >= 400 &&
    error.statusCode < 600
      ? error.statusCode
      : 500

  const payload = {
    success: false,
    error: {
      message:
        statusCode === 500
          ? 'An unexpected server error occurred.'
          : error.message || 'Request failed.',
      statusCode,
    },
  }

  if (env.nodeEnvironment !== 'production' && error.stack) {
    payload.error.stack = error.stack
  }

  if (env.nodeEnvironment !== 'production') {
    console.error(error)
  }

  response.status(statusCode).json(payload)
}
