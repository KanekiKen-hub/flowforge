# Redis and BullMQ execution queue

## Local Redis

This project is developed on Windows with Ubuntu WSL2. The simplest local setup is to install Redis inside WSL:

```sh
sudo apt update
sudo apt install redis-server
sudo service redis-server start
redis-cli ping
```

If Redis does not start, verify it with `redis-cli ping` and keep the service running while using FlowForge.

## Environment variables

Set these in `backend/.env`:

```text
REDIS_URL=redis://127.0.0.1:6379
EXECUTION_QUEUE_NAME=flowforge-executions
WORKER_CONCURRENCY=2
```

Do not commit `backend/.env`. Use `backend/.env.example` only for placeholders.

## Processes

Start MySQL and Redis first, then run:

```sh
cd backend
npm run dev
# or without watch mode:
npm start
```

In a separate terminal:

```sh
cd backend
npm run worker
```

The Express API never starts the worker automatically.

## Execution lifecycle

1. The API validates ownership and idempotency.
2. MySQL receives a `PENDING` Execution record.
3. BullMQ receives a job referencing that execution ID.
4. The worker loads the execution and workflow from MySQL.
5. The worker invokes the existing execution engine.
6. MySQL stores final status, output, error, logs, and node states.

MySQL is authoritative. Redis is only job transport and cancellation signaling.

## Recovery and cancellation

- Queue infrastructure failures (API execute or webhook trigger) mark the execution `FAILED` with an enqueue error instead of leaving it permanently pending, and clear the idempotency lock so clients can retry once Redis recovers.
- Worker startup does not automatically replay PENDING executions. Recover pending jobs from the queue or a reconciliation job before claiming full recovery.
- BullMQ queue retries are disabled by default. Node-level HTTP retries remain configured on HTTP action nodes.
- Cancellation updates MySQL first and publishes a Redis cancellation signal/key. Workers subscribe via Redis Pub/Sub with MySQL fallback polling and stop downstream nodes.
- Workers atomically claim `PENDING` executions in MySQL; duplicate jobs skip `RUNNING`, `SUCCESS`, `FAILED`, and `CANCELLED` executions, while stalled jobs (`stalledCounter > 0`) still in `RUNNING` are marked `FAILED` instead of re-executing partially completed workflows.

The system does not guarantee exactly-once webhook or job delivery.
