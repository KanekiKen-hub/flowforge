import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  getNextRunAt,
  normalizeScheduleInput,
  ScheduleType,
} from '../src/scheduling/scheduleTime.js'

test('calculates daily and weekly schedules in their IANA timezone', () => {
  const daily = normalizeScheduleInput({
    enabled: true,
    scheduleType: ScheduleType.DAILY,
    timezone: 'America/New_York',
    hour: 9,
    minute: 0,
  })
  assert.equal(
    getNextRunAt(daily, new Date('2026-03-08T06:00:00.000Z')).toISOString(),
    '2026-03-08T13:00:00.000Z',
  )

  const weekly = normalizeScheduleInput({
    enabled: true,
    scheduleType: ScheduleType.WEEKLY,
    timezone: 'America/New_York',
    weekdays: [1],
    hour: 9,
    minute: 15,
  })
  assert.equal(
    getNextRunAt(weekly, new Date('2026-03-08T14:00:00.000Z')).toISOString(),
    '2026-03-09T13:15:00.000Z',
  )
})

test('cron recurrence handles daylight-saving gaps and repeated local times', () => {
  const springForward = normalizeScheduleInput({
    enabled: true,
    scheduleType: ScheduleType.CRON,
    timezone: 'America/New_York',
    cronExpression: '30 2 * * *',
  })
  assert.equal(
    getNextRunAt(
      springForward,
      new Date('2026-03-08T06:00:00.000Z'),
    ).toISOString(),
    '2026-03-08T07:30:00.000Z',
  )

  const fallBack = normalizeScheduleInput({
    enabled: true,
    scheduleType: ScheduleType.CRON,
    timezone: 'America/New_York',
    cronExpression: '30 1 * * *',
  })
  assert.equal(
    getNextRunAt(fallBack, new Date('2026-11-01T04:00:00.000Z')).toISOString(),
    '2026-11-01T05:30:00.000Z',
  )
  assert.equal(
    getNextRunAt(fallBack, new Date('2026-11-01T05:45:00.000Z')).toISOString(),
    '2026-11-02T06:30:00.000Z',
  )
})

test('intervals use elapsed seconds and schedules reject invalid timezone or cron', () => {
  const interval = normalizeScheduleInput({
    enabled: true,
    scheduleType: ScheduleType.INTERVAL,
    timezone: 'UTC',
    intervalSeconds: 90,
  })
  assert.equal(
    getNextRunAt(interval, new Date('2026-01-01T00:00:00.000Z')).toISOString(),
    '2026-01-01T00:01:30.000Z',
  )
  assert.throws(() => normalizeScheduleInput({
    enabled: true,
    scheduleType: ScheduleType.DAILY,
    timezone: 'Not/A_Timezone',
    hour: 9,
    minute: 0,
  }), /valid IANA timezone/)
  assert.throws(() => normalizeScheduleInput({
    enabled: true,
    scheduleType: ScheduleType.CRON,
    timezone: 'UTC',
    cronExpression: '61 * * * *',
  }), /Invalid cron expression/)
})
