import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import {
  decryptCredentialSecret,
  encryptCredentialSecret,
  parseCredentialEncryptionKey,
} from '../src/credentials/credentialEncryption.js'

test('credential encryption round-trips data with a fresh IV per operation', () => {
  process.env.CREDENTIAL_ENCRYPTION_KEY = randomBytes(32).toString('base64')
  const secret = { accessToken: 'credential-test-secret', nested: ['value'] }

  const first = encryptCredentialSecret(secret)
  const second = encryptCredentialSecret(secret)

  assert.deepEqual(decryptCredentialSecret(first), secret)
  assert.deepEqual(decryptCredentialSecret(second), secret)
  assert.notEqual(first.secretIv, second.secretIv)
  assert.notEqual(first.secretCiphertext, second.secretCiphertext)
})

test('credential decryption rejects modified ciphertext, IV, authentication tag, and version', () => {
  process.env.CREDENTIAL_ENCRYPTION_KEY = randomBytes(32).toString('base64')
  const encrypted = encryptCredentialSecret({ value: 'tamper-check' })

  for (const field of ['secretCiphertext', 'secretIv', 'secretAuthTag']) {
    const original = encrypted[field]
    const replacement = original[0] === 'A' ? 'B' : 'A'
    const changed = { ...encrypted, [field]: `${replacement}${original.slice(1)}` }
    assert.throws(() => decryptCredentialSecret(changed), /could not be decrypted/)
  }
  assert.throws(
    () => decryptCredentialSecret({ ...encrypted, encryptionVersion: 99 }),
    /unsupported encryption version/,
  )
})

test('credential key parsing rejects missing, non-canonical, and wrong-length keys', () => {
  assert.throws(() => parseCredentialEncryptionKey(undefined), /is required/)
  assert.throws(() => parseCredentialEncryptionKey('not-a-key'), /32-byte key/)
  assert.throws(
    () => parseCredentialEncryptionKey(randomBytes(31).toString('base64')),
    /32-byte key/,
  )
  assert.equal(parseCredentialEncryptionKey(randomBytes(32).toString('base64')).length, 32)
})

test('credential encryption refuses to run without key configuration', () => {
  const configuredKey = process.env.CREDENTIAL_ENCRYPTION_KEY
  delete process.env.CREDENTIAL_ENCRYPTION_KEY
  assert.throws(
    () => encryptCredentialSecret({ value: 'not-stored' }),
    /CREDENTIAL_ENCRYPTION_KEY is required/,
  )
  process.env.CREDENTIAL_ENCRYPTION_KEY = configuredKey
})
