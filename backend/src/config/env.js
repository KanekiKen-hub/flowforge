import dotenv from 'dotenv'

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
const workerConcurrency = Number.parseInt(
  process.env.WORKER_CONCURRENCY || '2',
  10,
)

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
  workerConcurrency:
    Number.isInteger(workerConcurrency) && workerConcurrency > 0
      ? workerConcurrency
      : 2,
})
