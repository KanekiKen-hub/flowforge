import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import jwt from 'jsonwebtoken'
import { randomUUID } from 'node:crypto'

process.env.NODE_ENV = 'test'

process.env.JWT_SECRET = 'node-test-only-secret-that-is-not-used-in-production'
process.env.JWT_EXPIRES_IN = '1h'

let app
let prisma
let server
let baseUrl
let testEmail
let testUserId
const testPassword = 'TestPassword123!'

before(async () => {
  ;({ default: app } = await import('../src/app.js'))
  ;({ prisma } = await import('../src/config/prisma.js'))

  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const address = server.address()
      baseUrl = `http://127.0.0.1:${address.port}`
      resolve()
    })
  })
})

after(async () => {
  if (testUserId) {
    await prisma.user.deleteMany({
      where: { id: testUserId },
    })
  }
  await prisma.$disconnect()
  if (server) {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()))
    })
  }
})

async function post(path, body, token) {
  const response = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })

  const payload = await response.json()
  return { response, payload }
}

test('registers a user and never returns the password hash', async () => {
  testEmail = `auth-${randomUUID()}@example.com`
  const { response, payload } = await post('/api/auth/register', {
    name: '  Auth Test  ',
    email: `  ${testEmail.toUpperCase()}  `,
    password: testPassword,
  })

  assert.equal(response.status, 201)
  assert.equal(payload.success, true)
  assert.equal(payload.data.user.email, testEmail)
  assert.equal(typeof payload.data.token, 'string')
  assert.equal('passwordHash' in payload.data.user, false)
  assert.equal('password' in payload.data.user, false)
  testUserId = payload.data.user.id
})

test('rejects duplicate email registration', async () => {
  const { response, payload } = await post('/api/auth/register', {
    name: 'Duplicate User',
    email: testEmail,
    password: testPassword,
  })

  assert.equal(response.status, 409)
  assert.equal(payload.success, false)
})

test('logs in successfully', async () => {
  const { response, payload } = await post('/api/auth/login', {
    email: testEmail.toUpperCase(),
    password: testPassword,
  })

  assert.equal(response.status, 200)
  assert.equal(typeof payload.data.token, 'string')
  assert.equal('passwordHash' in payload.data.user, false)
})

test('rejects an incorrect password with a generic error', async () => {
  const { response, payload } = await post('/api/auth/login', {
    email: testEmail,
    password: 'WrongPassword123!',
  })

  assert.equal(response.status, 401)
  assert.equal(payload.error.message, 'Invalid email or password.')
})

test('rejects a nonexistent email with a generic error', async () => {
  const { response, payload } = await post('/api/auth/login', {
    email: `missing-${randomUUID()}@example.com`,
    password: testPassword,
  })

  assert.equal(response.status, 401)
  assert.equal(payload.error.message, 'Invalid email or password.')
})

test('rejects missing authentication token', async () => {
  const response = await fetch(`${baseUrl}/api/auth/me`)
  const payload = await response.json()

  assert.equal(response.status, 401)
  assert.equal(payload.error.message, 'Authentication token is required.')
})

test('rejects invalid authentication token', async () => {
  const response = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: 'Bearer invalid-token' },
  })
  const payload = await response.json()

  assert.equal(response.status, 401)
  assert.equal(payload.error.message, 'Invalid authentication token.')
})

test('rejects expired authentication token', async () => {
  const expiredToken = jwt.sign(
    { sub: testUserId },
    process.env.JWT_SECRET,
    { expiresIn: -1 },
  )
  const response = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: `Bearer ${expiredToken}` },
  })
  const payload = await response.json()

  assert.equal(response.status, 401)
  assert.equal(payload.error.message, 'Authentication token has expired.')
})

test('returns the authenticated user from /me', async () => {
  const login = await post('/api/auth/login', {
    email: testEmail,
    password: testPassword,
  })
  const token = login.payload.data.token

  const response = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  const payload = await response.json()

  assert.equal(response.status, 200)
  assert.equal(payload.data.user.id, testUserId)
  assert.equal(payload.data.user.email, testEmail)
  assert.equal('passwordHash' in payload.data.user, false)
})
