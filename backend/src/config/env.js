import dotenv from 'dotenv'

dotenv.config()

const port = Number.parseInt(process.env.PORT || '5000', 10)
const nodeEnvironment = process.env.NODE_ENV || 'development'
const clientUrl = process.env.CLIENT_URL || 'http://localhost:5173'
const databaseUrl = process.env.DATABASE_URL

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

export const env = Object.freeze({
  port,
  nodeEnvironment,
  clientUrl,
  databaseUrl,
})
