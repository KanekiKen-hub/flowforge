import { useEffect, useState } from 'react'
import { apiRequest } from '../../api/client.js'

const WEEKDAYS = [
  ['Sunday', 0],
  ['Monday', 1],
  ['Tuesday', 2],
  ['Wednesday', 3],
  ['Thursday', 4],
  ['Friday', 5],
  ['Saturday', 6],
]
const TIMEZONES = typeof Intl.supportedValuesOf === 'function'
  ? ['UTC', ...Intl.supportedValuesOf('timeZone')]
  : ['UTC', 'America/New_York', 'Europe/London', 'Asia/Kolkata', 'Asia/Tokyo']

function localDateTimeToIso(value, timezone) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value)
  if (!match) throw new Error('Choose a valid date and time.')
  const [, year, month, day, hour, minute] = match.map(Number)
  const target = Date.UTC(year, month - 1, day, hour, minute)
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  })

  let candidate = target
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const parts = Object.fromEntries(
      formatter.formatToParts(new Date(candidate))
        .filter((part) => part.type !== 'literal')
        .map((part) => [part.type, Number(part.value)]),
    )
    const represented = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second,
    )
    candidate += target - represented
  }

  const resultingParts = Object.fromEntries(
    formatter.formatToParts(new Date(candidate))
      .filter((part) => part.type !== 'literal')
      .map((part) => [part.type, Number(part.value)]),
  )
  if (
    resultingParts.year !== year ||
    resultingParts.month !== month ||
    resultingParts.day !== day ||
    resultingParts.hour !== hour ||
    resultingParts.minute !== minute
  ) {
    throw new Error('That local time does not exist in the selected timezone.')
  }
  return new Date(candidate).toISOString()
}

function isoToLocalDateTime(value, timezone) {
  if (!value) return ''
  try {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat('en-CA', {
        timeZone: timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }).formatToParts(new Date(value))
        .filter((part) => part.type !== 'literal')
        .map((part) => [part.type, part.value]),
    )
    return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`
  } catch {
    return ''
  }
}

function formatRunTime(value, timezone) {
  if (!value) return 'Not scheduled'
  try {
    return new Date(value).toLocaleString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: timezone,
    })
  } catch {
    return new Date(value).toLocaleString()
  }
}

function makeDefaultForm() {
  return {
    enabled: false,
    scheduleType: 'daily',
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    runAt: '',
    intervalSeconds: 3600,
    hour: 9,
    minute: 0,
    weekdays: [1],
    cronExpression: '0 9 * * 1-5',
  }
}

function WorkflowSchedulePanel({ workflowId }) {
  const [form, setForm] = useState(makeDefaultForm)
  const [schedule, setSchedule] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    let active = true
    async function loadSchedule() {
      setLoading(true)
      setError('')
      try {
        const payload = await apiRequest(
          `/workflows/${encodeURIComponent(workflowId)}/schedule`,
        )
        if (!active) return
        const loaded = payload.data.schedule
        setSchedule(loaded)
        if (loaded) {
          setForm({
            enabled: loaded.enabled,
            scheduleType: loaded.scheduleType,
            timezone: loaded.timezone,
            runAt: isoToLocalDateTime(
              loaded.configuration?.runAt,
              loaded.timezone,
            ),
            intervalSeconds: loaded.configuration?.intervalSeconds ?? 3600,
            hour: loaded.configuration?.hour ?? 9,
            minute: loaded.configuration?.minute ?? 0,
            weekdays: loaded.configuration?.weekdays ?? [1],
            cronExpression: loaded.cronExpression || '0 9 * * 1-5',
          })
        }
      } catch (loadError) {
        if (active) setError(loadError.message || 'Unable to load schedule.')
      } finally {
        if (active) setLoading(false)
      }
    }
    loadSchedule()
    return () => {
      active = false
    }
  }, [workflowId])

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }))
  }

  async function saveSchedule(event) {
    event.preventDefault()
    if (saving) return
    setSaving(true)
    setError('')
    setMessage('')

    try {
      const body = {
        enabled: form.enabled,
        scheduleType: form.scheduleType,
        timezone: form.timezone.trim(),
        expectedRevision: schedule?.revision ?? null,
      }
      if (form.scheduleType === 'once') {
        body.runAt = localDateTimeToIso(form.runAt, form.timezone.trim())
      } else if (form.scheduleType === 'interval') {
        body.intervalSeconds = Number(form.intervalSeconds)
      } else if (form.scheduleType === 'daily') {
        body.hour = Number(form.hour)
        body.minute = Number(form.minute)
      } else if (form.scheduleType === 'weekly') {
        body.hour = Number(form.hour)
        body.minute = Number(form.minute)
        body.weekdays = form.weekdays
      } else {
        body.cronExpression = form.cronExpression
      }

      const payload = await apiRequest(
        `/workflows/${encodeURIComponent(workflowId)}/schedule`,
        { method: 'PUT', body: JSON.stringify(body) },
      )
      const saved = payload.data.schedule
      setSchedule(saved)
      setMessage('Schedule saved.')
    } catch (saveError) {
      setError(saveError.message || 'Unable to save schedule.')
    } finally {
      setSaving(false)
    }
  }

  function toggleWeekday(day) {
    setForm((current) => ({
      ...current,
      weekdays: current.weekdays.includes(day)
        ? current.weekdays.filter((value) => value !== day)
        : [...current.weekdays, day].sort((a, b) => a - b),
    }))
  }

  return (
    <section aria-label="Workflow schedule" className="workflow-schedule">
      <div className="workflow-schedule-heading">
        <div>
          <h2>Schedule</h2>
          <p>Scheduled executions are created by the server, not this editor.</p>
        </div>
        {schedule && (
          <span className={schedule.enabled ? 'workflow-schedule-enabled' : ''}>
            {schedule.enabled ? 'Enabled' : 'Disabled'}
          </span>
        )}
      </div>
      {error && <p className="workflow-schedule-error" role="alert">{error}</p>}
      {message && <p className="workflow-schedule-success" role="status">{message}</p>}
      {loading ? (
        <p role="status">Loading schedule…</p>
      ) : (
        <form className="workflow-schedule-form" onSubmit={saveSchedule}>
          <label className="workflow-schedule-toggle">
            <input
              checked={form.enabled}
              onChange={(event) => update('enabled', event.target.checked)}
              type="checkbox"
            />
            <span>Enable scheduled runs</span>
          </label>
          <label className="workflow-editor-field">
            <span>Schedule type</span>
            <select
              onChange={(event) => update('scheduleType', event.target.value)}
              value={form.scheduleType}
            >
              <option value="once">One time</option>
              <option value="interval">Interval</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="cron">Custom cron</option>
            </select>
          </label>
          <label className="workflow-editor-field">
            <span>Timezone (IANA)</span>
            <input
              list="workflow-schedule-timezones"
              onChange={(event) => update('timezone', event.target.value)}
              placeholder="America/New_York"
              value={form.timezone}
            />
            <datalist id="workflow-schedule-timezones">
              {TIMEZONES.map((timezone) => (
                <option key={timezone} value={timezone} />
              ))}
            </datalist>
          </label>

          {form.scheduleType === 'once' && (
            <label className="workflow-editor-field">
              <span>Run at in the selected timezone</span>
              <input
                onChange={(event) => update('runAt', event.target.value)}
                type="datetime-local"
                value={form.runAt}
              />
            </label>
          )}
          {form.scheduleType === 'interval' && (
            <label className="workflow-editor-field">
              <span>Interval (seconds, minimum 60)</span>
              <input
                max={31536000}
                min={60}
                onChange={(event) => update('intervalSeconds', event.target.value)}
                type="number"
                value={form.intervalSeconds}
              />
            </label>
          )}
          {(form.scheduleType === 'daily' || form.scheduleType === 'weekly') && (
            <>
              {form.scheduleType === 'weekly' && (
                <fieldset className="workflow-schedule-weekdays">
                  <legend>Run on</legend>
                  {WEEKDAYS.map(([name, day]) => (
                    <label key={day}>
                      <input
                        checked={form.weekdays.includes(day)}
                        onChange={() => toggleWeekday(day)}
                        type="checkbox"
                      />
                      {name}
                    </label>
                  ))}
                </fieldset>
              )}
              <div className="workflow-schedule-time">
                <label className="workflow-editor-field">
                  <span>Hour (0-23)</span>
                  <input
                    max={23}
                    min={0}
                    onChange={(event) => update('hour', event.target.value)}
                    type="number"
                    value={form.hour}
                  />
                </label>
                <label className="workflow-editor-field">
                  <span>Minute (0-59)</span>
                  <input
                    max={59}
                    min={0}
                    onChange={(event) => update('minute', event.target.value)}
                    type="number"
                    value={form.minute}
                  />
                </label>
              </div>
            </>
          )}
          {form.scheduleType === 'cron' && (
            <>
              <label className="workflow-editor-field">
                <span>Five-field cron expression</span>
                <input
                  onChange={(event) => update('cronExpression', event.target.value)}
                  placeholder="0 9 * * 1-5"
                  value={form.cronExpression}
                />
              </label>
              <p className="workflow-schedule-help">
                minute hour day-of-month month day-of-week
              </p>
            </>
          )}
          <div className="workflow-schedule-next">
            <span>Next run</span>
            <strong>{formatRunTime(schedule?.nextRunAt, schedule?.timezone || form.timezone)}</strong>
            <span>Previous run</span>
            <strong>{formatRunTime(schedule?.lastRunAt, schedule?.timezone || form.timezone)}</strong>
          </div>
          <button className="workflow-schedule-save" disabled={saving} type="submit">
            {saving ? 'Saving…' : 'Save schedule'}
          </button>
        </form>
      )}
    </section>
  )
}

export default WorkflowSchedulePanel
