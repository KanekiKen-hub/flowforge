import { env } from '../config/env.js'

export function errorMiddleware(error, _request, response, _next) {
  let statusCode =
    Number.isInteger(error.statusCode) &&
    error.statusCode >= 400 &&
    error.statusCode < 600
      ? error.statusCode
      : 500

  if (error?.type === 'entity.too.large') statusCode = 413
  if (error?.type === 'entity.parse.failed') statusCode = 400

  const payload = {
    success: false,
    error: {
      message:
        statusCode === 500
          ? 'An unexpected server error occurred.'
          : error?.type === 'entity.parse.failed'
            ? 'Malformed JSON payload.'
            : error?.type === 'entity.too.large'
              ? 'Request payload is too large.'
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
