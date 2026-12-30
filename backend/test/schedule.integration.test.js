import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import bcrypt from 'bcryptjs'

process.env.NODE_ENV = 'test'
process.env.JWT_SECRET =
  process.env.JWT_SECRET || 'node-test-only-schedule-secret-long-enough'
process.env.JWT_EXPIRES_IN = '1h'

let app
let prisma
let server
let baseUrl
let owner
let other
let ownerToken
let otherToken
let workflow
let triggerId

before(async () => {
  ;({ default: app } = await import('../src/app.js'))
  ;({ prisma } = await import('../src/config/prisma.js'))

  const passwordHash = await bcrypt.hash('ScheduleTest123!', 4)
  const suffix = randomUUID()
  owner = await prisma.user.create({
    data: {
      name: 'Schedule Test Owner',
      email: `schedule-owner-${suffix}@example.com`,
      passwordHash,
    },
  })
  other = await prisma.user.create({
    data: {
      name: 'Schedule Test Other',
      email: `schedule-other-${suffix}@example.com`,
      passwordHash,
    },
  })
  workflow = await prisma.workflow.create({
    data: {
      name: `Schedule integration ${suffix}`,
      status: 'active',
      triggerType: 'scheduled',
      triggerConfig: {},
      userId: owner.id,
    },
  })
  triggerId = `schedule-trigger-${suffix}`
  await prisma.workflowNode.create({
    data: {
      id: triggerId,
      workflowId: workflow.id,
      type: 'trigger',
      name: 'Scheduled trigger',
      config: { triggerType: 'scheduled' },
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
    password: 'ScheduleTest123!',
  })).payload.data.token
  otherToken = (await post('/api/auth/login', {
    email: other.email,
    password: 'ScheduleTest123!',
  })).payload.data.token
})

after(async () => {
  if (workflow) await prisma.workflow.deleteMany({ where: { id: workflow.id } })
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

async function putSchedule(body, token = ownerToken) {
  return request(`/api/workflows/${workflow.id}/schedule`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  })
}

test('schedule API validates ownership, types, timezone, and concurrent updates', async () => {
  const foreign = await request(
    `/api/workflows/${workflow.id}/schedule`,
    { headers: { Authorization: `Bearer ${otherToken}` } },
  )
  assert.equal(foreign.response.status, 404)

  const invalidTimezone = await putSchedule({
    enabled: true,
    scheduleType: 'daily',
    timezone: 'Invalid/Zone',
    hour: 8,
    minute: 0,
  })
  assert.equal(invalidTimezone.response.status, 400)
  const invalidCron = await putSchedule({
    enabled: true,
    scheduleType: 'cron',
    timezone: 'UTC',
    cronExpression: '61 * * * *',
  })
  assert.equal(invalidCron.response.status, 400)

  const daily = await putSchedule({
    enabled: true,
    scheduleType: 'daily',
    timezone: 'America/New_York',
    hour: 9,
    minute: 30,
    expectedRevision: null,
  })
  assert.equal(daily.response.status, 200)
  assert.equal(daily.payload.data.schedule.scheduleType, 'daily')
  assert.ok(new Date(daily.payload.data.schedule.nextRunAt) > new Date())
  let schedule = daily.payload.data.schedule

  const weekly = await putSchedule({
    enabled: true,
    scheduleType: 'weekly',
    timezone: 'Europe/London',
    weekdays: [1, 3, 5],
    hour: 8,
    minute: 15,
    expectedRevision: schedule.revision,
  })
  assert.equal(weekly.response.status, 200)
  schedule = weekly.payload.data.schedule
  assert.deepEqual(schedule.configuration.weekdays, [1, 3, 5])

  const cron = await putSchedule({
    enabled: true,
    scheduleType: 'cron',
    timezone: 'UTC',
    cronExpression: '*/15 * * * *',
    expectedRevision: schedule.revision,
  })
  assert.equal(cron.response.status, 200)
  schedule = cron.payload.data.schedule
  assert.equal(schedule.cronExpression, '*/15 * * * *')

  const staleWrite = await putSchedule({
    enabled: false,
    scheduleType: 'cron',
    timezone: 'UTC',
    cronExpression: '0 * * * *',
    expectedRevision: schedule.revision - 1,
  })
  assert.equal(staleWrite.response.status, 409)

  const disabled = await putSchedule({
    enabled: false,
    scheduleType: 'cron',
    timezone: 'UTC',
    cronExpression: '*/15 * * * *',
    expectedRevision: schedule.revision,
  })
  assert.equal(disabled.response.status, 200)
  assert.equal(disabled.payload.data.schedule.enabled, false)
  assert.equal(disabled.payload.data.schedule.nextRunAt, null)
})

test('due occurrences are coalesced, concurrency-safe, and atomically outboxed', async () => {
  const once = await putSchedule({
    enabled: true,
    scheduleType: 'once',
    timezone: 'UTC',
    runAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
    expectedRevision: (await prisma.workflowSchedule.findUnique({
      where: { workflowId: workflow.id },
    })).revision,
  })
  assert.equal(once.response.status, 200)
  const scheduleId = once.payload.data.schedule.id
  const dueAt = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000)
  await prisma.workflowSchedule.update({
    where: { id: scheduleId },
    data: { nextRunAt: dueAt },
  })

  const { processDueSchedule } = await import('../src/services/workflowSchedule.service.js')
  const attempts = await Promise.all([
    processDueSchedule(scheduleId, new Date()),
    processDueSchedule(scheduleId, new Date()),
  ])
  assert.equal(attempts.filter((result) => result.outcome === 'created').length, 1)

  let occurrence = await prisma.workflowScheduleOccurrence.findUnique({
    where: {
      scheduleId_scheduledFor: { scheduleId, scheduledFor: dueAt },
    },
    include: {
      execution: {
        include: { outboxEvents: true, idempotencies: true },
      },
    },
  })
  assert.ok(occurrence)
  assert.equal(occurrence.execution.status, 'PENDING')
  assert.equal(occurrence.execution.outboxEvents.length, 1)
  assert.equal(occurrence.execution.outboxEvents[0].status, 'PENDING')
  assert.equal(occurrence.execution.idempotencies.length, 1)
  const { dispatchOutboxBatch } = await import('../src/services/outbox.service.js')
  const failedDispatch = await dispatchOutboxBatch({
    executionIds: [occurrence.executionId],
    enqueueExecution: async () => {
      throw new Error('Simulated Redis outage')
    },
    maxAttempts: 5,
    baseBackoffMs: 10,
    maxBackoffMs: 50,
  })
  assert.equal(failedDispatch.results[0].outcome, 'retry_scheduled')
  assert.equal(
    (await prisma.outboxEvent.findUnique({
      where: { executionId_eventType: {
        executionId: occurrence.executionId,
        eventType: 'execution.created',
      } },
    })).status,
    'PENDING',
  )
  assert.equal((await prisma.workflowSchedule.findUnique({
    where: { id: scheduleId },
  })).enabled, false)

  const updateResult = await putSchedule({
    enabled: true,
    scheduleType: 'daily',
    timezone: 'UTC',
    hour: 9,
    minute: 0,
    expectedRevision: (await prisma.workflowSchedule.findUnique({
      where: { id: scheduleId },
    })).revision,
  })
  assert.equal(updateResult.response.status, 200)
  const recoveryDueAt = new Date(dueAt.getTime() - 60 * 1000)
  await prisma.workflowSchedule.update({
    where: { id: scheduleId },
    data: { nextRunAt: recoveryDueAt },
  })
  const recoveryNow = new Date()
  const recoveryAttempts = await Promise.all([
    processDueSchedule(scheduleId, recoveryNow),
    processDueSchedule(scheduleId, recoveryNow),
  ])
  assert.equal(recoveryAttempts.filter((result) => result.outcome === 'created').length, 1)
  occurrence = await prisma.workflowScheduleOccurrence.findUnique({
    where: {
      scheduleId_scheduledFor: { scheduleId, scheduledFor: recoveryDueAt },
    },
  })
  assert.ok(occurrence)
  const recoveredSchedule = await prisma.workflowSchedule.findUnique({
    where: { id: scheduleId },
  })
  assert.ok(recoveredSchedule.nextRunAt > new Date())

  await prisma.workflow.update({
    where: { id: workflow.id },
    data: { status: 'draft' },
  })
  const inactiveDue = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000)
  await prisma.workflowSchedule.update({
    where: { id: scheduleId },
    data: { nextRunAt: inactiveDue },
  })
  const beforeCount = await prisma.workflowScheduleOccurrence.count({
    where: { scheduleId },
  })
  const inactiveResult = await processDueSchedule(scheduleId, new Date())
  assert.equal(inactiveResult.outcome, 'workflow_inactive')
  assert.equal(
    await prisma.workflowScheduleOccurrence.count({ where: { scheduleId } }),
    beforeCount,
  )
  assert.equal(
    (await prisma.workflowSchedule.findUnique({
      where: { id: scheduleId },
    })).lastRunAt.toISOString(),
    recoveryNow.toISOString(),
  )

  const priorOccurrences = await prisma.workflowScheduleOccurrence.findMany({
    where: { scheduleId },
    select: { id: true },
  })
  assert.ok(priorOccurrences.length >= 2)
  await prisma.workflow.delete({ where: { id: workflow.id } })
  workflow = null
  assert.equal(await prisma.workflowSchedule.count({ where: { id: scheduleId } }), 0)
  assert.equal(
    await prisma.workflowScheduleOccurrence.count({
      where: { id: { in: priorOccurrences.map((item) => item.id) } },
    }),
    0,
  )
})
