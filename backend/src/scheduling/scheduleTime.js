import { CronExpressionParser } from 'cron-parser'
import { createHttpError } from '../utils/httpError.js'

export const ScheduleType = Object.freeze({
  ONCE: 'once',
  INTERVAL: 'interval',
  DAILY: 'daily',
  WEEKLY: 'weekly',
  CRON: 'cron',
})

const SCHEDULE_TYPES = new Set(Object.values(ScheduleType))
const MAX_INTERVAL_SECONDS = 365 * 24 * 60 * 60

function isIntegerInRange(value, min, max) {
  return Number.isInteger(value) && value >= min && value <= max
}

export function validateTimezone(timezone) {
  if (typeof timezone !== 'string' || timezone.length > 64 || !timezone.trim()) {
    throw createHttpError(400, 'A valid IANA timezone is required.')
  }
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone }).format()
  } catch {
    throw createHttpError(400, 'A valid IANA timezone is required.')
  }
  return timezone
}

function validateCronExpression(expression, timezone) {
  if (typeof expression !== 'string' || expression.length > 191 ||
      expression.trim().split(/\s+/).length !== 5) {
    throw createHttpError(400, 'Cron expressions must use five fields: minute hour day month weekday.')
  }
  try {
    CronExpressionParser.parse(expression, {
      currentDate: new Date(),
      tz: timezone,
    }).next()
  } catch {
    throw createHttpError(400, 'Invalid cron expression.')
  }
  return expression.trim()
}

function validateRunAt(value) {
  if (typeof value !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) {
    throw createHttpError(400, 'One-time schedules require an ISO 8601 date-time with a timezone offset.')
  }
  const parsed = new Date(value)
  if (!Number.isFinite(parsed.getTime())) {
    throw createHttpError(400, 'Invalid one-time schedule date.')
  }
  return parsed.toISOString()
}

export function normalizeScheduleInput(body = {}) {
  if (typeof body.enabled !== 'boolean') {
    throw createHttpError(400, 'enabled must be a boolean.')
  }
  if (!SCHEDULE_TYPES.has(body.scheduleType)) {
    throw createHttpError(400, 'Invalid schedule type.')
  }

  const timezone = validateTimezone(body.timezone ?? 'UTC')
  const configuration = {}
  let cronExpression = null

  switch (body.scheduleType) {
    case ScheduleType.ONCE:
      configuration.runAt = validateRunAt(body.runAt)
      break
    case ScheduleType.INTERVAL:
      if (!isIntegerInRange(body.intervalSeconds, 60, MAX_INTERVAL_SECONDS)) {
        throw createHttpError(400, 'intervalSeconds must be between 60 and 31536000.')
      }
      configuration.intervalSeconds = body.intervalSeconds
      break
    case ScheduleType.DAILY:
      if (!isIntegerInRange(body.hour, 0, 23) ||
          !isIntegerInRange(body.minute, 0, 59)) {
        throw createHttpError(400, 'Daily schedules require hour 0-23 and minute 0-59.')
      }
      configuration.hour = body.hour
      configuration.minute = body.minute
      break
    case ScheduleType.WEEKLY: {
      if (!Array.isArray(body.weekdays) || body.weekdays.length < 1 ||
          body.weekdays.length > 7 ||
          body.weekdays.some((day) => !isIntegerInRange(day, 0, 6)) ||
          new Set(body.weekdays).size !== body.weekdays.length) {
        throw createHttpError(400, 'Weekly schedules require unique weekdays from 0 (Sunday) to 6 (Saturday).')
      }
      if (!isIntegerInRange(body.hour, 0, 23) ||
          !isIntegerInRange(body.minute, 0, 59)) {
        throw createHttpError(400, 'Weekly schedules require hour 0-23 and minute 0-59.')
      }
      configuration.weekdays = [...body.weekdays].sort((a, b) => a - b)
      configuration.hour = body.hour
      configuration.minute = body.minute
      break
    }
    case ScheduleType.CRON:
      cronExpression = validateCronExpression(body.cronExpression, timezone)
      break
    default:
      throw createHttpError(400, 'Invalid schedule type.')
  }

  return {
    enabled: body.enabled,
    scheduleType: body.scheduleType,
    timezone,
    cronExpression,
    configuration,
  }
}

export function getNextRunAt(schedule, fromDate = new Date()) {
  if (schedule.scheduleType === ScheduleType.ONCE) {
    return new Date(schedule.configuration.runAt)
  }
  if (schedule.scheduleType === ScheduleType.INTERVAL) {
    return new Date(
      fromDate.getTime() + schedule.configuration.intervalSeconds * 1000,
    )
  }

  let expression = schedule.cronExpression
  if (schedule.scheduleType === ScheduleType.DAILY) {
    expression = `${schedule.configuration.minute} ${schedule.configuration.hour} * * *`
  } else if (schedule.scheduleType === ScheduleType.WEEKLY) {
    expression =
      `${schedule.configuration.minute} ${schedule.configuration.hour} * * ` +
      schedule.configuration.weekdays.join(',')
  }

  const iterator = CronExpressionParser.parse(expression, {
    currentDate: fromDate,
    tz: schedule.timezone,
  })
  return iterator.next().toDate()
}
