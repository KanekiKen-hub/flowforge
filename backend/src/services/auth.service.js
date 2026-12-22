import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { prisma } from '../config/prisma.js'
import { env } from '../config/env.js'
import { createHttpError } from '../utils/httpError.js'
import { toSafeUser } from '../utils/safeUser.js'

const BCRYPT_ROUNDS = 12

function normalizeEmail(email) {
  return email.trim().toLowerCase()
}

function validateName(name) {
  return typeof name === 'string' && name.trim().length >= 2
}

function validateEmail(email) {
  return (
    typeof email === 'string' &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
  )
}

function validatePassword(password) {
  return typeof password === 'string' && password.length >= 8
}

function createToken(user) {
  return jwt.sign(
    { sub: user.id },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn },
  )
}

export async function registerUser({ name, email, password } = {}) {
  if (!validateName(name)) {
    throw createHttpError(400, 'Name must be at least 2 characters.')
  }
  if (!validateEmail(email)) {
    throw createHttpError(400, 'A valid email address is required.')
  }
  if (!validatePassword(password)) {
    throw createHttpError(400, 'Password must be at least 8 characters.')
  }

  const normalizedEmail = normalizeEmail(email)
  const existingUser = await prisma.user.findUnique({
    where: { email: normalizedEmail },
  })

  if (existingUser) {
    throw createHttpError(409, 'An account with that email already exists.')
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS)

  let user
  try {
    user = await prisma.user.create({
      data: {
        name: name.trim(),
        email: normalizedEmail,
        passwordHash,
      },
    })
  } catch (error) {
    if (error?.code === 'P2002') {
      throw createHttpError(409, 'An account with that email already exists.')
    }
    throw error
  }

  const safeUser = toSafeUser(user)
  return {
    user: safeUser,
    token: createToken(user),
  }
}

export async function loginUser({ email, password } = {}) {
  if (!validateEmail(email) || !validatePassword(password)) {
    throw createHttpError(401, 'Invalid email or password.')
  }

  const normalizedEmail = normalizeEmail(email)
  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
  })

  if (!user) {
    throw createHttpError(401, 'Invalid email or password.')
  }

  const passwordMatches = await bcrypt.compare(password, user.passwordHash)
  if (!passwordMatches) {
    throw createHttpError(401, 'Invalid email or password.')
  }

  const safeUser = toSafeUser(user)
  return {
    user: safeUser,
    token: createToken(user),
  }
}

export async function getUserById(userId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
  })

  if (!user) {
    throw createHttpError(401, 'Invalid or expired authentication token.')
  }

  return toSafeUser(user)
}
