import { createHash } from 'node:crypto'
import { prisma } from '../config/prisma.js'
import { createHttpError } from '../utils/httpError.js'
import { createExecutionWithOutbox } from './execution.service.js'
import { getNextRunAt, normalizeScheduleInput, ScheduleType } from '../scheduling/scheduleTime.js'

function serializeSchedule(schedule) {
  if (!schedule) return null
  return {
    id: schedule.id,
    workflowId: schedule.workflowId,
    scheduleType: schedule.scheduleType,
    cronExpression: schedule.cronExpression,
    configuration: schedule.configuration,
    timezone: schedule.timezone,
    enabled: schedule.enabled,
    revision: schedule.revision,
    nextRunAt: schedule.nextRunAt,
    lastRunAt: schedule.lastRunAt,
    createdAt: schedule.createdAt,
    updatedAt: schedule.updatedAt,
  }
}

async function findOwnedWorkflow(userId, workflowId) {
  const workflow = await prisma.workflow.findFirst({
    where: { id: workflowId, userId },
    select: { id: true },
  })
  if (!workflow) throw createHttpError(404, 'Workflow not found.')
}

export async function getWorkflowSchedule(userId, workflowId) {
  await findOwnedWorkflow(userId, workflowId)
  const schedule = await prisma.workflowSchedule.findUnique({
    where: { workflowId },
  })
  return serializeSchedule(schedule)
}

export async function saveWorkflowSchedule(userId, workflowId, body = {}) {
  await findOwnedWorkflow(userId, workflowId)
  const normalized = normalizeScheduleInput(body)
  const existing = await prisma.workflowSchedule.findUnique({
    where: { workflowId },
  })
  const expectedRevision = body.expectedRevision

  if (existing) {
    if (expectedRevision !== existing.revision) {
      throw createHttpError(409, 'Schedule changed since it was loaded. Reload before saving.')
    }
  } else if (expectedRevision !== undefined && expectedRevision !== null) {
    throw createHttpError(409, 'Schedule changed since it was loaded. Reload before saving.')
  }

  const nextRunAt = normalized.enabled
    ? getNextRunAt({ ...normalized }, new Date())
    : null
  const data = {
    ...normalized,
    nextRunAt,
  }

  try {
    if (!existing) {
      const created = await prisma.workflowSchedule.create({
        data: { ...data, workflowId },
      })
      return serializeSchedule(created)
    }

    const updated = await prisma.workflowSchedule.updateMany({
      where: {
        id: existing.id,
        workflowId,
        revision: expectedRevision,
      },
      data: { ...data, revision: { increment: 1 } },
    })
    if (updated.count !== 1) {
      throw createHttpError(409, 'Schedule changed since it was loaded. Reload before saving.')
    }
    return serializeSchedule(await prisma.workflowSchedule.findUnique({
      where: { id: existing.id },
    }))
  } catch (error) {
    if (error?.code === 'P2002') {
      throw createHttpError(409, 'A schedule was created concurrently. Reload before saving.')
    }
    throw error
  }
}

export async function processDueSchedule(scheduleId, now = new Date()) {
  const candidate = await prisma.workflowSchedule.findUnique({
    where: { id: scheduleId },
    select: { workflowId: true, enabled: true, nextRunAt: true },
  })
  if (!candidate?.enabled || !candidate.nextRunAt || candidate.nextRunAt > now) {
    return { outcome: 'not_due', scheduleId }
  }

  try {
    return await prisma.$transaction(async (tx) => {
      const workflowRows = await tx.$queryRaw`
        SELECT status
        FROM workflows
        WHERE id = ${candidate.workflowId}
        FOR UPDATE
      `
      if (workflowRows.length === 0) {
        return { outcome: 'workflow_missing', scheduleId }
      }
      const schedule = await tx.workflowSchedule.findUnique({
        where: { id: scheduleId },
        include: { workflow: { select: { id: true, userId: true } } },
      })
      if (!schedule?.enabled || !schedule.nextRunAt || schedule.nextRunAt > now) {
        return { outcome: 'not_due', scheduleId }
      }

      const scheduledFor = schedule.nextRunAt
      const active = workflowRows[0].status === 'active'
      const oneTime = schedule.scheduleType === ScheduleType.ONCE
      const nextRunAt = oneTime ? null : getNextRunAt(schedule, now)
      const updated = await tx.workflowSchedule.updateMany({
        where: {
          id: schedule.id,
          enabled: true,
          nextRunAt: scheduledFor,
        },
        data: {
          enabled: oneTime ? false : true,
          nextRunAt,
          ...(active ? { lastRunAt: now } : {}),
        },
      })
      if (updated.count !== 1) return { outcome: 'claimed_elsewhere', scheduleId }
      if (!active) return { outcome: 'workflow_inactive', scheduleId }

      const execution = await createExecutionWithOutbox(tx, {
        workflowId: schedule.workflowId,
        userId: schedule.workflow.userId,
        input: {},
        availableAt: now,
        idempotencyKey: createHash('sha256')
          .update(`${schedule.id}:${scheduledFor.toISOString()}`)
          .digest('hex'),
      })
      await tx.workflowScheduleOccurrence.create({
        data: {
          scheduleId: schedule.id,
          scheduledFor,
          executionId: execution.id,
        },
      })
      return {
        outcome: 'created',
        scheduleId,
        executionId: execution.id,
        scheduledFor,
      }
    }, { maxWait: 10000, timeout: 15000 })
  } catch (error) {
    if (error?.code === 'P2002') {
      const occurrence = await prisma.workflowScheduleOccurrence.findUnique({
        where: {
          scheduleId_scheduledFor: {
            scheduleId,
            scheduledFor: candidate.nextRunAt,
          },
        },
        select: { executionId: true },
      })
      if (occurrence) {
        return {
          outcome: 'duplicate',
          scheduleId,
          executionId: occurrence.executionId,
        }
      }
    }
    throw error
  }
}

export async function processDueSchedules({
  now = new Date(),
  batchSize = 50,
} = {}) {
  const schedules = await prisma.workflowSchedule.findMany({
    where: {
      enabled: true,
      nextRunAt: { lte: now },
    },
    orderBy: [{ nextRunAt: 'asc' }, { id: 'asc' }],
    take: batchSize,
    select: { id: true },
  })
  const results = []
  for (const schedule of schedules) {
    results.push(await processDueSchedule(schedule.id, now))
  }
  return results
}
