# Redis, BullMQ, and Transactional Outbox Execution Architecture

## Local Redis

This project is developed on Windows with Ubuntu WSL2. Install and run Redis inside WSL2:

```sh
sudo apt update
sudo apt install redis-server
sudo service redis-server start
redis-cli ping
```

Verify Redis responds `PONG` and keep both MySQL and Redis running while using FlowForge.

## Environment variables

Set these in `backend/.env`:

```text
REDIS_URL="redis://127.0.0.1:6379"
EXECUTION_QUEUE_NAME="flowforge-executions"
WORKER_CONCURRENCY="2"
OUTBOX_POLL_INTERVAL_MS="250"
OUTBOX_BATCH_SIZE="20"
OUTBOX_CLAIM_LEASE_MS="30000"
OUTBOX_BASE_BACKOFF_MS="500"
OUTBOX_MAX_BACKOFF_MS="30000"
OUTBOX_MAX_ATTEMPTS="25"
OUTBOX_RECONCILE_INTERVAL_MS="15000"
OUTBOX_PENDING_GRACE_MS="15000"
```

Do not commit `backend/.env`. Use `backend/.env.example` only for safe placeholders.

## Processes

Start MySQL and Redis first, then run each backend process in a separate terminal:

1. Express API:

```sh
cd backend
npm run dev
# or without watch mode:
npm start
```

2. Outbox Dispatcher:

```sh
cd backend
npm run dispatcher
```

3. Execution Worker:

```sh
cd backend
npm run worker
```

The Express API never starts the worker or dispatcher automatically.

## Transactional Outbox Architecture

MySQL is the authoritative source of truth. Redis/BullMQ is strictly the job transport and fast cancellation signal layer.

### 1. Execution creation lifecycle (API & Webhooks)

1. The API validates authentication/ownership (or public webhook configuration and payload) and checks `Idempotency-Key` when supplied.
2. Inside a single MySQL `prisma.$transaction`, the API atomically creates:
   - `Execution` (`status = 'PENDING'`)
   - `OutboxEvent` (`eventType = 'execution.created'`, `status = 'PENDING'`, unique on `(executionId, eventType)`)
   - `ExecutionIdempotency` (when an `Idempotency-Key` is provided)
3. The transaction either commits all records or rolls back all records. Redis is never called inside the database transaction or during execution creation.
4. The API immediately responds `HTTP 202 Accepted` (`status = 'PENDING'`).

### 2. Dispatcher lifecycle (`npm run dispatcher`)

1. The dispatcher polls `outbox_events` for rows with `status = 'PENDING'` and `availableAt <= now`.
2. Each candidate row is claimed atomically outside any long-lived transaction via `UPDATE ... WHERE id = ? AND status = 'PENDING' AND availableAt <= ?`, setting `status = 'CLAIMED'`, `claimedBy`, `claimedAt`, and `claimExpiresAt`. Concurrent dispatchers cannot claim the same row.
3. Before publishing, the dispatcher checks the authoritative `Execution` row in MySQL:
   - If `CANCELLED` or deleted, the outbox event is marked `CANCELLED`.
   - If already `RUNNING`, `SUCCESS`, or `FAILED` (e.g., an earlier dispatcher crashed after `queue.add()`), the outbox event is marked `DISPATCHED` without re-enqueueing.
4. If `PENDING`, the dispatcher publishes to BullMQ outside any MySQL transaction using deterministic `jobId = execution-<executionId>`.
5. Only after `queue.add()` succeeds is the outbox event marked `DISPATCHED` (`processedAt` recorded and claim cleared).

### 3. Worker lifecycle (`npm run worker`)

1. BullMQ delivers the job to a worker process.
2. The worker atomically claims the execution in MySQL via `UPDATE executions SET status = 'RUNNING', startedAt = now WHERE id = ? AND status = 'PENDING'`.
3. If `count === 0`:
   - `SUCCESS`, `FAILED`, `CANCELLED`, or active `RUNNING` executions are skipped.
   - If `status === 'RUNNING'` and `job.stalledCounter > 0` (BullMQ detected a stalled lock after a worker crash), the execution and its active nodes are marked `FAILED` instead of blindly replaying partially completed steps.
4. The worker executes nodes sequentially, persisting `ExecutionNode` and `ExecutionLog` records and subscribing to cross-process cancellation (`Redis Pub/Sub` + MySQL fallback polling).
5. Final `SUCCESS` / `FAILED` / `CANCELLED` updates use conditional `updateMany` guards so terminal states cannot be overwritten.

## Recovery, Reconciliation, and Retry Policy

### Retry policy

- **Outbox dispatch retries**: Temporary Redis/BullMQ enqueue failures transition the claimed `OutboxEvent` back to `PENDING`, increment `attempts`, store `lastError`, clear the claim, and schedule `availableAt` using bounded exponential backoff:
  `min(OUTBOX_BASE_BACKOFF_MS * 2^(attempts - 1), OUTBOX_MAX_BACKOFF_MS)`.
- **Exhausted outbox retries**: When `attempts >= OUTBOX_MAX_ATTEMPTS`, the outbox event and its still-`PENDING` execution are atomically marked `FAILED` with an `ExecutionLog` entry.
- **BullMQ job retries**: Disabled (`attempts: 1`) so entire workflows are never blindly retried after partial execution. Node-level HTTP retries remain configured on HTTP Request action nodes.

### Automatic recovery and reconciliation

Both on dispatcher startup and on `OUTBOX_RECONCILE_INTERVAL_MS`:

1. **Stale claim recovery**: Any `CLAIMED` outbox event with `claimExpiresAt < now` is atomically released back to `PENDING` with a recovery `ExecutionLog`.
2. **Missing/failed outbox recovery**: `PENDING` executions older than `OUTBOX_PENDING_GRACE_MS` without an active outbox event (missing row, or `FAILED`/`CANCELLED` outbox while execution is still `PENDING`) have dispatch eligibility restored in `outbox_events` and logged.
3. **Lost Redis queue job recovery**: For `PENDING` executions whose outbox event has been `DISPATCHED` past `OUTBOX_PENDING_GRACE_MS`, reconciliation checks BullMQ via `getJob('execution-<executionId>')` when Redis is reachable. If the job is missing (or stale completed/failed in Redis while DB is still `PENDING`), the outbox event is safely reset to `PENDING` for re-dispatch.
4. **Safety invariants**: Reconciliation never alters valid `RUNNING` executions and never replays terminal (`SUCCESS`, `FAILED`, `CANCELLED`) executions. It is idempotent when run repeatedly.

### Duplicate delivery handling

- Deterministic BullMQ `jobId` (`execution-<executionId>`) deduplicates jobs already in Redis.
- MySQL atomic `PENDING -> RUNNING` claiming ensures duplicate BullMQ deliveries or concurrent dispatchers cannot execute the same workflow twice.

### Cancellation

- `POST /api/executions/:id/cancel` atomically transitions `PENDING` or `RUNNING` executions (and active nodes / pending outbox events) to `CANCELLED` in MySQL first, then best-effort publishes a Redis Pub/Sub cancellation message and key.

## Known Limitations

- The system provides **at-least-once dispatch and delivery**, not exactly-once execution across external HTTP side effects: if a worker crashes *after* an external HTTP request succeeds on a third-party server but *before* committing to MySQL, the execution is marked `FAILED` on stall detection rather than replayed.
- Stalled worker recovery depends on BullMQ's default 30s lock duration and 30s stalled check interval when a worker process terminates abruptly (`SIGKILL`).
- Public webhook rate limiting remains per-process in memory.
