import jwt from 'jsonwebtoken'
import { env } from '../config/env.js'
import { prisma } from '../config/prisma.js'
import { createHttpError } from '../utils/httpError.js'
import { toSafeUser } from '../utils/safeUser.js'

export async function requireAuth(request, _response, next) {
  const authorization = request.headers.authorization

  if (
    typeof authorization !== 'string' ||
    !authorization.startsWith('Bearer ')
  ) {
    return next(createHttpError(401, 'Authentication token is required.'))
  }

  const token = authorization.slice('Bearer '.length).trim()
  if (!token) {
    return next(createHttpError(401, 'Authentication token is required.'))
  }

  try {
    const payload = jwt.verify(token, env.jwtSecret)
    if (typeof payload.sub !== 'string' || !payload.sub) {
      throw createHttpError(401, 'Invalid authentication token.')
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
    })
    if (!user) {
      throw createHttpError(401, 'Invalid authentication token.')
    }

    request.user = toSafeUser(user)
    return next()
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      return next(createHttpError(401, 'Authentication token has expired.'))
    }
    if (error instanceof jwt.JsonWebTokenError) {
      return next(createHttpError(401, 'Invalid authentication token.'))
    }
    return next(error)
  }
}
