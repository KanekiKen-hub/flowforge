import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import bcrypt from 'bcryptjs'

process.env.NODE_ENV = 'test'
process.env.JWT_SECRET =
  process.env.JWT_SECRET || 'node-test-only-credential-secret-long-enough'

let app
let prisma
let server
let baseUrl
let owner
let other
let ownerToken
let otherToken
let createdCredentialId
let queuedWorkflowId
const credentialSecret = `credential-integration-${randomUUID()}`

before(async () => {
  ;({ default: app } = await import('../src/app.js'))
  ;({ prisma } = await import('../src/config/prisma.js'))

  const passwordHash = await bcrypt.hash('CredentialTest123!', 4)
  const suffix = randomUUID()
  owner = await prisma.user.create({
    data: {
      name: 'Credential Test Owner',
      email: `credential-owner-${suffix}@example.com`,
      passwordHash,
    },
  })
  other = await prisma.user.create({
    data: {
      name: 'Credential Test Other',
      email: `credential-other-${suffix}@example.com`,
      passwordHash,
    },
  })

  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`
      resolve()
    })
  })
  ownerToken = (await post('/api/auth/login', {
    email: owner.email,
    password: 'CredentialTest123!',
  })).payload.data.token
  otherToken = (await post('/api/auth/login', {
    email: other.email,
    password: 'CredentialTest123!',
  })).payload.data.token
})

after(async () => {
  if (queuedWorkflowId) {
    await prisma.execution.deleteMany({ where: { workflowId: queuedWorkflowId } })
    await prisma.workflow.deleteMany({ where: { id: queuedWorkflowId } })
  }
  if (createdCredentialId) {
    await prisma.credential.deleteMany({ where: { id: createdCredentialId } })
  }
  await prisma.user.deleteMany({
    where: { id: { in: [owner?.id, other?.id].filter(Boolean) } },
  })
  await prisma.$disconnect()
  if (server) {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()))
    })
  }
})

async function request(path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, options)
  const payload = response.status === 204 ? null : await response.json()
  return { response, payload }
}

async function post(path, body, token) {
  return request(path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  })
}

test('credential API requires authentication and exposes only safe metadata', async () => {
  const unauthenticated = await request('/api/credentials')
  assert.equal(unauthenticated.response.status, 401)

  const created = await post('/api/credentials', {
    name: 'Integration test API',
    provider: 'bearer-token',
    secret: credentialSecret,
  }, ownerToken)
  assert.equal(created.response.status, 201)
  const credential = created.payload.data.credential
  createdCredentialId = credential.id
  assert.deepEqual(Object.keys(credential).sort(), [
    'createdAt',
    'id',
    'name',
    'provider',
    'updatedAt',
  ])
  assert.equal(JSON.stringify(created.payload).includes(credentialSecret), false)
  assert.equal(JSON.stringify(created.payload).includes('secretCiphertext'), false)

  const stored = await prisma.credential.findUnique({
    where: { id: credential.id },
  })
  assert.equal(stored.secretCiphertext !== credentialSecret, true)
  assert.equal(stored.secretAuthTag.length > 0, true)
  assert.equal(stored.secretIv.length > 0, true)

  const list = await request('/api/credentials', {
    headers: { Authorization: `Bearer ${ownerToken}` },
  })
  assert.equal(list.response.status, 200)
  assert.deepEqual(Object.keys(list.payload.data.credentials[0]).sort(), [
    'createdAt',
    'id',
    'name',
    'provider',
    'updatedAt',
  ])
  const detail = await request(`/api/credentials/${credential.id}`, {
    headers: { Authorization: `Bearer ${ownerToken}` },
  })
  assert.equal(detail.response.status, 200)
  assert.equal(JSON.stringify(detail.payload).includes(credentialSecret), false)
  assert.equal(JSON.stringify(detail.payload).includes('secretCiphertext'), false)
})

test('execution outbox payload contains only identifiers, never credential material', async () => {
  const workflow = await prisma.workflow.create({
    data: {
      name: `Credential queue payload ${randomUUID()}`,
      status: 'active',
      triggerType: 'manual',
      triggerConfig: {},
      userId: owner.id,
    },
  })
  queuedWorkflowId = workflow.id
  const { createQueuedExecution } = await import('../src/services/execution.service.js')
  const { execution } = await createQueuedExecution(owner.id, workflow.id, {})
  const event = await prisma.outboxEvent.findFirst({
    where: { executionId: execution.id },
    select: { payload: true },
  })

  assert.deepEqual(Object.keys(event.payload).sort(), [
    'executionId',
    'userId',
    'workflowId',
  ])
  assert.equal(JSON.stringify(event.payload).includes(credentialSecret), false)
})

test('credential API isolates owners and supports rotation and deletion', async () => {
  const otherList = await request('/api/credentials', {
    headers: { Authorization: `Bearer ${otherToken}` },
  })
  assert.equal(otherList.response.status, 200)
  assert.equal(otherList.payload.data.credentials.some(
    (credential) => credential.id === createdCredentialId,
  ), false)

  const foreign = await request(`/api/credentials/${createdCredentialId}`, {
    headers: { Authorization: `Bearer ${otherToken}` },
  })
  assert.equal(foreign.response.status, 404)

  const rotatedSecret = `rotated-${randomUUID()}`
  const rotated = await request(`/api/credentials/${createdCredentialId}`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${ownerToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ secret: rotatedSecret }),
  })
  assert.equal(rotated.response.status, 200)
  assert.equal(JSON.stringify(rotated.payload).includes(rotatedSecret), false)

  const { resolveCredentialForHttpRequest } =
    await import('../src/services/credential.service.js')
  await assert.rejects(
    resolveCredentialForHttpRequest(other.id, {
      mode: 'credential',
      credentialId: createdCredentialId,
      authType: 'bearer',
    }),
    (error) => error.statusCode === 422,
  )
  const resolved = await resolveCredentialForHttpRequest(owner.id, {
    mode: 'credential',
    credentialId: createdCredentialId,
    authType: 'bearer',
  })
  assert.equal(resolved.value, rotatedSecret)

  const removed = await request(`/api/credentials/${createdCredentialId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${ownerToken}` },
  })
  assert.equal(removed.response.status, 204)
  createdCredentialId = null
})

test('credential API rejects invalid providers without returning submitted secrets', async () => {
  const response = await post('/api/credentials', {
    name: 'Invalid provider test',
    provider: 'unsupported-provider',
    secret: credentialSecret,
  }, ownerToken)
  assert.equal(response.response.status, 400)
  assert.equal(JSON.stringify(response.payload).includes(credentialSecret), false)
})
