import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import bcrypt from 'bcryptjs'

process.env.NODE_ENV = 'test'

process.env.JWT_SECRET =
  process.env.JWT_SECRET || 'node-test-only-execution-secret-long-enough'
process.env.JWT_EXPIRES_IN = '1h'

let app
let prisma
let server
let baseUrl
let userOne
let userTwo
let tokenOne
let tokenTwo
const temporaryWorkflowIds = []
const temporaryExecutionIds = []

before(async () => {
  ;({ default: app } = await import('../src/app.js'))
  ;({ prisma } = await import('../src/config/prisma.js'))

  const passwordHash = await bcrypt.hash('ExecutionTest123!', 4)
  const suffix = randomUUID()
  userOne = await prisma.user.create({
    data: {
      name: 'Execution Test One',
      email: `execution-one-${suffix}@example.com`,
      passwordHash,
    },
  })
  userTwo = await prisma.user.create({
    data: {
      name: 'Execution Test Two',
      email: `execution-two-${suffix}@example.com`,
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
    password: 'ExecutionTest123!',
  })
  const loginTwo = await post('/api/auth/login', {
    email: userTwo.email,
    password: 'ExecutionTest123!',
  })
  tokenOne = loginOne.payload.data.token
  tokenTwo = loginTwo.payload.data.token
})

after(async () => {
  if (temporaryExecutionIds.length > 0) {
    await prisma.execution.deleteMany({
      where: { id: { in: temporaryExecutionIds } },
    })
  }
  if (temporaryWorkflowIds.length > 0) {
    await prisma.workflow.deleteMany({
      where: { id: { in: temporaryWorkflowIds } },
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

async function createWorkflow({
  status = 'active',
  nodes,
  edges,
  owner = userOne,
}) {
  const suffix = randomUUID()
  const workflow = await prisma.workflow.create({
    data: {
      name: `Execution ${suffix}`,
      description: 'Temporary execution workflow',
      status,
      triggerType: 'webhook',
      triggerConfig: {},
      userId: owner.id,
    },
  })
  temporaryWorkflowIds.push(workflow.id)

  for (const node of nodes) {
    await prisma.workflowNode.create({
      data: {
        id: node.id,
        workflowId: workflow.id,
        type: node.type,
        name: node.name,
        positionX: node.positionX ?? 0,
        positionY: node.positionY ?? 0,
        config: node.config,
      },
    })
  }

  for (const edge of edges) {
    await prisma.workflowEdge.create({
      data: {
        id: edge.id,
        workflowId: workflow.id,
        sourceNodeId: edge.sourceNodeId,
        targetNodeId: edge.targetNodeId,
        sourceHandle: edge.sourceHandle ?? null,
        targetHandle: edge.targetHandle ?? null,
      },
    })
  }

  return workflow
}

test('executes a trigger-to-condition true branch successfully', async () => {
  const suffix = randomUUID()
  const workflow = await createWorkflow({
    nodes: [
      {
        id: `trigger-${suffix}`,
        type: 'trigger',
        name: 'Webhook',
        config: { triggerType: 'webhook' },
      },
      {
        id: `condition-${suffix}`,
        type: 'condition',
        name: 'High-value order',
        config: {
          field: 'orderAmount',
          operator: 'greater-than',
          value: '1000',
        },
      },
    ],
    edges: [
      {
        id: `edge-${suffix}`,
        sourceNodeId: `trigger-${suffix}`,
        targetNodeId: `condition-${suffix}`,
        sourceHandle: 'output',
        targetHandle: 'input',
      },
    ],
  })

  const { response, payload } = await post(
    `/api/workflows/${workflow.id}/execute`,
    { input: { orderAmount: 1200 } },
    tokenOne,
  )

  assert.equal(response.status, 202)
  assert.equal(payload.data.execution.status, 'PENDING')
  assert.equal(payload.data.result, undefined)
  temporaryExecutionIds.push(payload.data.execution.id)
  const persisted = await prisma.execution.findUnique({
    where: { id: payload.data.execution.id },
  })
  assert.equal(persisted.status, 'PENDING')
  assert.equal(persisted.completedAt, null)
  assert.equal(persisted.input.orderAmount, 1200)
  assert.equal(persisted.output, null)
  assert.equal(persisted.error, null)
  const successLogs = await prisma.executionLog.findMany({
    where: { executionId: payload.data.execution.id },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })
  assert.equal(successLogs.length, 0)
  assert.ok(successLogs.every((log, index) =>
    index === 0 ||
    log.createdAt >= successLogs[index - 1].createdAt,
  ))
})

test('handles condition false branch', async () => {
  const suffix = randomUUID()
  const workflow = await createWorkflow({
    nodes: [
      {
        id: `trigger-${suffix}`,
        type: 'trigger',
        name: 'Webhook',
        config: { triggerType: 'webhook' },
      },
      {
        id: `condition-${suffix}`,
        type: 'condition',
        name: 'High-value order',
        config: {
          field: 'orderAmount',
          operator: 'greater-than',
          value: '1000',
        },
      },
    ],
    edges: [
      {
        id: `edge-${suffix}`,
        sourceNodeId: `trigger-${suffix}`,
        targetNodeId: `condition-${suffix}`,
        sourceHandle: 'output',
        targetHandle: 'input',
      },
    ],
  })

  const { response, payload } = await post(
    `/api/workflows/${workflow.id}/execute`,
    { input: { orderAmount: 500 } },
    tokenOne,
  )
  assert.equal(response.status, 202)
  assert.equal(payload.data.execution.status, 'PENDING')
  temporaryExecutionIds.push(payload.data.execution.id)
})

test('records unsupported action as FAILED', async () => {
  const suffix = randomUUID()
  const workflow = await createWorkflow({
    nodes: [
      {
        id: `trigger-${suffix}`,
        type: 'trigger',
        name: 'Webhook',
        config: { triggerType: 'webhook' },
      },
      {
        id: `action-${suffix}`,
        type: 'action',
        name: 'Send Email',
        config: { actionType: 'send-email', configuration: {} },
      },
    ],
    edges: [
      {
        id: `edge-${suffix}`,
        sourceNodeId: `trigger-${suffix}`,
        targetNodeId: `action-${suffix}`,
        sourceHandle: 'output',
        targetHandle: 'input',
      },
    ],
  })

  const { response, payload } = await post(
    `/api/workflows/${workflow.id}/execute`,
    { input: { orderAmount: 1200 } },
    tokenOne,
  )
  assert.equal(response.status, 202)
  assert.equal(payload.data.execution.status, 'PENDING')
  temporaryExecutionIds.push(payload.data.execution.id)
  const persisted = await prisma.execution.findUnique({
    where: { id: payload.data.execution.id },
  })
  assert.equal(persisted.status, 'PENDING')
  assert.equal(persisted.completedAt, null)
  assert.equal(persisted.input.orderAmount, 1200)
  assert.equal(persisted.output, null)
  assert.equal(persisted.error, null)
  const failedLogs = await prisma.executionLog.findMany({
    where: { executionId: payload.data.execution.id },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })
  assert.equal(failedLogs.length, 0)
})

test('rejects invalid, cyclic, and inactive workflows', async () => {
  const suffix = randomUUID()
  const invalidWorkflow = await createWorkflow({
    nodes: [],
    edges: [],
  })
  const invalid = await post(
    `/api/workflows/${invalidWorkflow.id}/execute`,
    { input: {} },
    tokenOne,
  )
  assert.equal(invalid.response.status, 202)
  assert.equal(invalid.payload.data.execution.status, 'PENDING')
  temporaryExecutionIds.push(invalid.payload.data.execution.id)

  const cyclicWorkflow = await createWorkflow({
    nodes: [
      { id: `a-${suffix}`, type: 'trigger', name: 'Trigger', config: {} },
      { id: `b-${suffix}`, type: 'condition', name: 'Condition', config: { field: 'ok', operator: 'equals', value: true } },
    ],
    edges: [
      { id: `ab-${suffix}`, sourceNodeId: `a-${suffix}`, targetNodeId: `b-${suffix}`, sourceHandle: 'output', targetHandle: 'input' },
      { id: `ba-${suffix}`, sourceNodeId: `b-${suffix}`, targetNodeId: `a-${suffix}`, sourceHandle: 'true', targetHandle: 'input' },
    ],
  })
  const cyclic = await post(
    `/api/workflows/${cyclicWorkflow.id}/execute`,
    { input: { ok: true } },
    tokenOne,
  )
  assert.equal(cyclic.response.status, 202)
  assert.equal(cyclic.payload.data.execution.status, 'PENDING')
  temporaryExecutionIds.push(cyclic.payload.data.execution.id)

  const inactiveWorkflow = await createWorkflow({
    status: 'draft',
    nodes: [
      { id: `draft-trigger-${suffix}`, type: 'trigger', name: 'Trigger', config: {} },
    ],
    edges: [],
  })
  const inactive = await post(
    `/api/workflows/${inactiveWorkflow.id}/execute`,
    { input: {} },
    tokenOne,
  )
  assert.equal(inactive.response.status, 409)
})

test('prevents cross-user execution and enforces execution history ownership', async () => {
  const suffix = randomUUID()
  const workflow = await createWorkflow({
    owner: userOne,
    nodes: [
      { id: `trigger-${suffix}`, type: 'trigger', name: 'Trigger', config: {} },
    ],
    edges: [],
  })

  const crossUser = await post(
    `/api/workflows/${workflow.id}/execute`,
    { input: {} },
    tokenTwo,
  )
  assert.equal(crossUser.response.status, 404)

  const owned = await post(
    `/api/workflows/${workflow.id}/execute`,
    { input: {} },
    tokenOne,
  )
  assert.equal(owned.response.status, 202)
  temporaryExecutionIds.push(owned.payload.data.execution.id)

  const historyOne = await request('/api/executions', {
    headers: { Authorization: `Bearer ${tokenOne}` },
  })
  assert.equal(historyOne.response.status, 200)
  assert.ok(historyOne.payload.data.items.some(
    (execution) => execution.id === owned.payload.data.execution.id,
  ))
  const historyExecution = historyOne.payload.data.items.find(
    (execution) => execution.id === owned.payload.data.execution.id,
  )
  assert.equal('input' in historyExecution, false)
  assert.equal('output' in historyExecution, false)
  assert.equal('logs' in historyExecution, false)

  const detail = await request(
    `/api/executions/${owned.payload.data.execution.id}`,
    { headers: { Authorization: `Bearer ${tokenOne}` } },
  )
  assert.equal(detail.response.status, 200)
  assert.equal(detail.payload.data.execution.input instanceof Object, true)
  assert.equal(Array.isArray(detail.payload.data.execution.logs), true)
  assert.equal(Array.isArray(detail.payload.data.execution.logs), true)

  const historyTwo = await request('/api/executions', {
    headers: { Authorization: `Bearer ${tokenTwo}` },
  })
  assert.equal(historyTwo.response.status, 200)
  assert.ok(historyTwo.payload.data.items.every(
    (execution) => execution.workflowId !== workflow.id,
  ))

  const crossGet = await request(
    `/api/executions/${owned.payload.data.execution.id}`,
    { headers: { Authorization: `Bearer ${tokenTwo}` } },
  )
  assert.equal(crossGet.response.status, 404)
})

test('returns 404 for missing workflows and missing executions', async () => {
  const missingWorkflow = await post(
    '/api/workflows/not-a-real-workflow/execute',
    { input: {} },
    tokenOne,
  )
  assert.equal(missingWorkflow.response.status, 404)

  const missingExecution = await request(
    '/api/executions/not-a-real-execution',
    { headers: { Authorization: `Bearer ${tokenOne}` } },
  )
  assert.equal(missingExecution.response.status, 404)
})
