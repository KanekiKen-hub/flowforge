# Workflow scheduling

## Schedule types and timezones

A workflow can have one schedule:

- **One time** stores one ISO 8601 instant. The editor interprets its local date/time in the selected IANA timezone and stores the corresponding UTC instant.
- **Interval** runs after a configured elapsed duration in seconds (60 seconds through 365 days). Intervals are not calendar-based; daylight-saving changes do not alter their elapsed duration.
- **Daily** runs at a selected hour and minute in the selected IANA timezone.
- **Weekly** runs on one or more weekdays (Sunday is `0`, Saturday is `6`) at a selected local time.
- **Custom cron** uses the standard five-field form `minute hour day-of-month month day-of-week`; minimum cadence is one minute. Seconds fields and extensions are rejected.

The backend validates timezones with the runtime's IANA timezone database and uses `cron-parser` for timezone-aware recurrence calculation. During a spring-forward gap, cron-parser advances a nonexistent local time to a valid local time on that day (for example, 02:30 becomes 03:30). During a repeated fall-back time, it schedules the first occurrence only. A one-time local time in a gap is rejected by the editor; an ambiguous one-time time resolves to the earlier occurrence.

`nextRunAt`, `lastRunAt`, and occurrence timestamps are persisted as UTC instants. `lastRunAt` records when the scheduler created the execution; the occurrence ledger separately records the planned `scheduledFor` time. The editor formats schedule timestamps in the configured timezone.

## Startup and recovery

Apply the additive Prisma migration with `npm run db:deploy`; do not reset the database. Start MySQL and Redis, then run each backend process in a separate terminal:

```sh
npm start
npm run dispatcher
npm run worker
npm run scheduler
```

The scheduler polls enabled due schedules according to `SCHEDULER_POLL_INTERVAL_MS` (default 1000) and `SCHEDULER_BATCH_SIZE` (default 50). It creates the same pending execution and transactional outbox event used by manual and webhook executions; the dispatcher and worker remain responsible for queueing and execution. Redis is not contacted during schedule polling or execution/outbox creation, so a Redis outage leaves the transactional outbox available for the dispatcher's existing retry and reconciliation behavior.

After downtime, at most one catch-up execution is created for each overdue schedule. It uses the schedule's oldest still-pending `nextRunAt`; subsequent missed occurrences are skipped and the next recurrence is calculated after the current scheduler time. A due one-time schedule is consumed after that attempt. If its workflow is inactive, no execution is created: recurring schedules advance past the missed time, and one-time schedules are consumed.

Multiple scheduler processes may run concurrently. A conditional database update claims the exact due `nextRunAt`; the claim, occurrence ledger row, execution, existing execution-idempotency record, and outbox event commit in one MySQL transaction. The deterministic per-occurrence idempotency key and unique constraints on `(scheduleId, scheduledFor)` and `executionId` guard duplicate creation. Schedule edits use an incrementing revision for optimistic concurrency; stale writes receive HTTP 409.

This prevents duplicate creation of a scheduled occurrence in the database; it does not guarantee exactly-once external side effects. External actions retain the execution worker's existing delivery and failure semantics.

## Schedule API

- `GET /api/workflows/:id/schedule` returns the owned workflow's schedule, or `null` when it has none.
- `PUT /api/workflows/:id/schedule` creates or updates the schedule. Include `expectedRevision: null` when creating, or the current integer revision when updating. Set `enabled: false` to disable it; a disabled schedule has no `nextRunAt`.

All schedule routes require authentication and enforce workflow ownership.
