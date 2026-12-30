import { randomBytes } from 'node:crypto'

process.env.CREDENTIAL_ENCRYPTION_KEY =
  randomBytes(32).toString('base64')
