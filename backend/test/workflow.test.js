import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import bcrypt from 'bcryptjs'

process.env.NODE_ENV = 'test'

process.env.JWT_SECRET =
  process.env.JWT_SECRET || 'node-test-only-workflow-secret-long-enough'
process.env.JWT_EXPIRES_IN = '1h'

let app
let prisma
let server
let baseUrl
let userOne
let userTwo
let tokenOne
let tokenTwo
let createdWorkflowId

before(async () => {
  ;({ default: app } = await import('../src/app.js'))
  ;({ prisma } = await import('../src/config/prisma.js'))

  const passwordHash = await bcrypt.hash('WorkflowTest123!', 4)
  const suffix = randomUUID()
  userOne = await prisma.user.create({
    data: {
      name: 'Workflow Test One',
      email: `workflow-one-${suffix}@example.com`,
      passwordHash,
    },
  })
  userTwo = await prisma.user.create({
    data: {
      name: 'Workflow Test Two',
      email: `workflow-two-${suffix}@example.com`,
      passwordHash,
    },
  })

  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`
      resolve()
    })
  })

  const loginOne = await post('/api/auth/login', {
    email: userOne.email,
    password: 'WorkflowTest123!',
  })
  const loginTwo = await post('/api/auth/login', {
    email: userTwo.email,
    password: 'WorkflowTest123!',
  })
  tokenOne = loginOne.payload.data.token
  tokenTwo = loginTwo.payload.data.token
})

after(async () => {
  if (createdWorkflowId) {
    await prisma.workflow.deleteMany({
      where: { id: createdWorkflowId },
    })
  }
  await prisma.user.deleteMany({
    where: { id: { in: [userOne?.id, userTwo?.id].filter(Boolean) } },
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
  const payload =
    response.status === 204 ? null : await response.json()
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

async function patch(path, body, token) {
  return request(path, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  })
}

async function put(path, body, token) {
  return request(path, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  })
}

test('rejects workflow requests without authentication', async () => {
  const { response } = await post('/api/workflows', {
    name: 'Unauthorized workflow',
  })
  assert.equal(response.status, 401)
})

test('rolls back workflow creation for invalid initial edge references', async () => {
  const beforeCount = await prisma.workflow.count({
    where: { userId: userOne.id },
  })
  const suffix = randomUUID()

  const { response } = await post(
    '/api/workflows',
    {
      name: 'Rolled back workflow',
      nodes: [
        {
          id: `rollback-node-${suffix}`,
          type: 'action',
          name: 'Rollback action',
          position: { x: 100, y: 100 },
          data: {},
        },
      ],
      edges: [
        {
          id: `rollback-edge-${suffix}`,
          source: 'missing-node',
          target: `rollback-node-${suffix}`,
          sourceHandle: 'output',
          targetHandle: 'input',
        },
      ],
    },
    tokenOne,
  )

  assert.equal(response.status, 400)
  const afterCount = await prisma.workflow.count({
    where: { userId: userOne.id },
  })
  assert.equal(afterCount, beforeCount)
  assert.equal(
    await prisma.workflow.count({
      where: { name: 'Rolled back workflow', userId: userOne.id },
    }),
    0,
  )
})

test('rolls back workflow creation when an initial node ID conflicts', async () => {
  const suffix = randomUUID()
  const conflictingNodeId = `conflict-node-${suffix}`
  const holderWorkflow = await prisma.workflow.create({
    data: {
      name: 'Node ID conflict holder',
      status: 'draft',
      triggerType: 'manual',
      triggerConfig: {},
      userId: userOne.id,
    },
  })
  await prisma.workflowNode.create({
    data: {
      id: conflictingNodeId,
      workflowId: holderWorkflow.id,
      type: 'trigger',
      name: 'Existing trigger',
      positionX: 0,
      positionY: 0,
      config: {},
    },
  })

  const beforeCount = await prisma.workflow.count({
    where: { userId: userOne.id },
  })
  const { response } = await post(
    '/api/workflows',
    {
      name: 'Conflicting node workflow',
      nodes: [
        {
          id: conflictingNodeId,
          type: 'trigger',
          name: 'Conflicting trigger',
          position: { x: 100, y: 100 },
          data: {},
        },
      ],
      edges: [],
    },
    tokenOne,
  )

  assert.equal(response.status, 409)
  const afterCount = await prisma.workflow.count({
    where: { userId: userOne.id },
  })
  assert.equal(afterCount, beforeCount)
  assert.equal(
    await prisma.workflow.count({
      where: { name: 'Conflicting node workflow', userId: userOne.id },
    }),
    0,
  )

  await prisma.workflow.delete({ where: { id: holderWorkflow.id } })
})

test('creates a workflow and initial definition atomically', async () => {
  const suffix = randomUUID()
  const triggerId = `create-trigger-${suffix}`
  const actionId = `create-action-${suffix}`
  const edgeId = `create-edge-${suffix}`

  const { response, payload } = await post(
    '/api/workflows',
    {
      name: 'Atomic definition workflow',
      description: 'Created with nodes and edges',
      nodes: [
        {
          id: triggerId,
          type: 'trigger',
          name: 'Webhook',
          position: { x: 100, y: 40 },
          data: { triggerType: 'webhook', configuration: {} },
        },
        {
          id: actionId,
          type: 'action',
          name: 'Send email',
          position: { x: 100, y: 240 },
          data: { actionType: 'email', configuration: {} },
        },
      ],
      edges: [
        {
          id: edgeId,
          source: triggerId,
          target: actionId,
          sourceHandle: 'output',
          targetHandle: 'input',
        },
      ],
    },
    tokenOne,
  )

  assert.equal(response.status, 201)
  assert.equal(payload.data.workflow.nodes.length, 2)
  assert.equal(payload.data.workflow.edges.length, 1)
  assert.deepEqual(
    payload.data.workflow.nodes.map((node) => node.id).sort(),
    [triggerId, actionId].sort(),
  )
  assert.equal(payload.data.workflow.edges[0].id, edgeId)

  await prisma.workflow.delete({
    where: { id: payload.data.workflow.id },
  })
})

test('creates a workflow owned by the authenticated user', async () => {
  const { response, payload } = await post(
    '/api/workflows',
    {
      name: 'Test workflow',
      description: 'Temporary workflow',
      triggerType: 'webhook',
      triggerConfig: { method: 'POST' },
    },
    tokenOne,
  )

  assert.equal(response.status, 201)
  assert.equal(payload.data.workflow.userId, userOne.id)
  assert.equal(payload.data.workflow.name, 'Test workflow')
  createdWorkflowId = payload.data.workflow.id
})

test('lists only workflows owned by the authenticated user', async () => {
  const { response, payload } = await request('/api/workflows', {
    headers: { Authorization: `Bearer ${tokenOne}` },
  })
  assert.equal(response.status, 200)
  assert.ok(payload.data.items.every((workflow) =>
    workflow.id === createdWorkflowId,
  ))

  const other = await request('/api/workflows', {
    headers: { Authorization: `Bearer ${tokenTwo}` },
  })
  assert.equal(other.response.status, 200)
  assert.ok(other.payload.data.items.every((workflow) =>
    workflow.id !== createdWorkflowId,
  ))
})

test('fetches an owned workflow', async () => {
  const { response, payload } = await request(
    `/api/workflows/${createdWorkflowId}`,
    { headers: { Authorization: `Bearer ${tokenOne}` } },
  )
  assert.equal(response.status, 200)
  assert.equal(payload.data.workflow.id, createdWorkflowId)
})

test('updates workflow metadata', async () => {
  const { response, payload } = await patch(
    `/api/workflows/${createdWorkflowId}`,
    { name: 'Updated workflow', description: 'Updated description' },
    tokenOne,
  )
  assert.equal(response.status, 200)
  assert.equal(payload.data.workflow.name, 'Updated workflow')
  assert.equal(payload.data.workflow.description, 'Updated description')
})

test('saves nodes and edges and is idempotent', async () => {
  const suffix = randomUUID()
  const definition = {
    nodes: [
      {
        id: `trigger-${suffix}`,
        type: 'trigger',
        name: 'Webhook',
        position: { x: 100, y: 40 },
        data: { triggerType: 'webhook', configuration: {} },
      },
      {
        id: `action-${suffix}`,
        type: 'action',
        name: 'Send email',
        position: { x: 100, y: 240 },
        data: { actionType: 'email', configuration: {} },
      },
    ],
    edges: [
      {
        id: `edge-${suffix}`,
        source: `trigger-${suffix}`,
        target: `action-${suffix}`,
        sourceHandle: 'output',
        targetHandle: 'input',
      },
    ],
  }

  const first = await put(
    `/api/workflows/${createdWorkflowId}/definition`,
    definition,
    tokenOne,
  )
  assert.equal(first.response.status, 200)
  assert.equal(first.payload.data.workflow.nodes.length, 2)
  assert.equal(first.payload.data.workflow.edges.length, 1)

  const second = await put(
    `/api/workflows/${createdWorkflowId}/definition`,
    definition,
    tokenOne,
  )
  assert.equal(second.response.status, 200)
  assert.equal(second.payload.data.workflow.nodes.length, 2)
  assert.equal(second.payload.data.workflow.edges.length, 1)
})

test('rejects invalid node and edge references', async () => {
  const invalid = await put(
    `/api/workflows/${createdWorkflowId}/definition`,
    {
      nodes: [
        {
          id: `node-${randomUUID()}`,
          type: 'action',
          name: 'Action',
          position: { x: 0, y: 0 },
          data: {},
        },
      ],
      edges: [
        {
          id: `edge-${randomUUID()}`,
          source: 'missing-node',
          target: `node-does-not-exist`,
          sourceHandle: 'output',
          targetHandle: 'input',
        },
      ],
    },
    tokenOne,
  )
  assert.equal(invalid.response.status, 400)
})

test('prevents cross-user access and returns 404', async () => {
  const fetchOther = await request(
    `/api/workflows/${createdWorkflowId}`,
    { headers: { Authorization: `Bearer ${tokenTwo}` } },
  )
  assert.equal(fetchOther.response.status, 404)

  const patchOther = await patch(
    `/api/workflows/${createdWorkflowId}`,
    { name: 'Hijacked' },
    tokenTwo,
  )
  assert.equal(patchOther.response.status, 404)

  const missing = await request('/api/workflows/not-a-workflow-id', {
    headers: { Authorization: `Bearer ${tokenOne}` },
  })
  assert.equal(missing.response.status, 404)
})

test('deletes an owned workflow', async () => {
  const { response } = await request(
    `/api/workflows/${createdWorkflowId}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenOne}` },
    },
  )
  assert.equal(response.status, 204)
  createdWorkflowId = null

  const missing = await request(
    `/api/workflows/not-a-workflow-id`,
    { headers: { Authorization: `Bearer ${tokenOne}` } },
  )
  assert.equal(missing.response.status, 404)
})
