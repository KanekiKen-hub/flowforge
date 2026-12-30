import dotenv from 'dotenv'
import { parseCredentialEncryptionKey } from '../credentials/credentialEncryption.js'

dotenv.config()

const port = Number.parseInt(process.env.PORT || '5000', 10)
const nodeEnvironment = process.env.NODE_ENV || 'development'
const clientUrl = process.env.CLIENT_URL || 'http://localhost:5173'
const databaseUrl = process.env.DATABASE_URL
const jwtSecret = process.env.JWT_SECRET
const jwtExpiresIn = process.env.JWT_EXPIRES_IN || '1h'
const publicApiUrl = process.env.PUBLIC_API_URL || null
const redisUrl = process.env.REDIS_URL || 'redis://127.0.0.1:6379'
const executionQueueName =
  process.env.EXECUTION_QUEUE_NAME || 'flowforge-executions'
parseCredentialEncryptionKey(process.env.CREDENTIAL_ENCRYPTION_KEY)

function parsePositiveInt(rawValue, fallback, { min = 1, max = Number.MAX_SAFE_INTEGER } = {}) {
  const parsed = Number.parseInt(rawValue ?? '', 10)
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    return fallback
  }
  return parsed
}

const workerConcurrency = parsePositiveInt(process.env.WORKER_CONCURRENCY, 2)
const outboxPollIntervalMs = parsePositiveInt(process.env.OUTBOX_POLL_INTERVAL_MS, 250, { min: 25, max: 60000 })
const outboxBatchSize = parsePositiveInt(process.env.OUTBOX_BATCH_SIZE, 20, { min: 1, max: 200 })
const outboxClaimLeaseMs = parsePositiveInt(process.env.OUTBOX_CLAIM_LEASE_MS, 30000, { min: 1000, max: 300000 })
const outboxBaseBackoffMs = parsePositiveInt(process.env.OUTBOX_BASE_BACKOFF_MS, 500, { min: 10, max: 60000 })
const outboxMaxBackoffMs = parsePositiveInt(process.env.OUTBOX_MAX_BACKOFF_MS, 30000, { min: 50, max: 300000 })
const outboxMaxAttempts = parsePositiveInt(process.env.OUTBOX_MAX_ATTEMPTS, 25, { min: 1, max: 1000 })
const outboxReconcileIntervalMs = parsePositiveInt(process.env.OUTBOX_RECONCILE_INTERVAL_MS, 15000, { min: 100, max: 300000 })
const outboxPendingGraceMs = parsePositiveInt(process.env.OUTBOX_PENDING_GRACE_MS, 15000, { min: 100, max: 300000 })
const schedulerPollIntervalMs = parsePositiveInt(process.env.SCHEDULER_POLL_INTERVAL_MS, 1000, { min: 100, max: 60000 })
const schedulerBatchSize = parsePositiveInt(process.env.SCHEDULER_BATCH_SIZE, 50, { min: 1, max: 500 })

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('Invalid PORT configuration. PORT must be between 1 and 65535.')
}

if (!['development', 'test', 'production'].includes(nodeEnvironment)) {
  throw new Error(
    'Invalid NODE_ENV configuration. Use development, test, or production.',
  )
}

if (nodeEnvironment === 'production' && !databaseUrl) {
  throw new Error('DATABASE_URL is required when NODE_ENV=production.')
}

if (
  databaseUrl &&
  !/^mysql:\/\//i.test(databaseUrl)
) {
  throw new Error('DATABASE_URL must be a valid MySQL connection URL.')
}

if (!jwtSecret) {
  throw new Error('JWT_SECRET is required.')
}

if (jwtSecret.length < 32) {
  throw new Error('JWT_SECRET must be at least 32 characters.')
}

if (typeof jwtExpiresIn !== 'string' || !jwtExpiresIn.trim()) {
  throw new Error('JWT_EXPIRES_IN must be a valid duration.')
}

if (typeof redisUrl !== 'string' || !/^rediss?:\/\//i.test(redisUrl.trim())) {
  throw new Error('REDIS_URL must be a valid Redis connection URL.')
}

if (typeof executionQueueName !== 'string' || !executionQueueName.trim()) {
  throw new Error('EXECUTION_QUEUE_NAME must be a non-empty string.')
}

export const env = Object.freeze({
  port,
  nodeEnvironment,
  clientUrl,
  databaseUrl,
  jwtSecret,
  jwtExpiresIn,
  publicApiUrl,
  redisUrl: redisUrl.trim(),
  executionQueueName: executionQueueName.trim(),
  workerConcurrency,
  outboxPollIntervalMs,
  outboxBatchSize,
  outboxClaimLeaseMs,
  outboxBaseBackoffMs,
  outboxMaxBackoffMs,
  outboxMaxAttempts,
  outboxReconcileIntervalMs,
  outboxPendingGraceMs,
  schedulerPollIntervalMs,
  schedulerBatchSize,
})
