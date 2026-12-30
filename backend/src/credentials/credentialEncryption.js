import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

export const CREDENTIAL_ENCRYPTION_VERSION = 1

export function parseCredentialEncryptionKey(value) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error('CREDENTIAL_ENCRYPTION_KEY is required.')
  }

  const encoded = value.trim()
  if (!/^[A-Za-z0-9+/]{43}=$/.test(encoded)) {
    throw new Error(
      'CREDENTIAL_ENCRYPTION_KEY must be a base64-encoded 32-byte key.',
    )
  }

  const key = Buffer.from(encoded, 'base64')
  if (key.length !== 32 || key.toString('base64') !== encoded) {
    throw new Error(
      'CREDENTIAL_ENCRYPTION_KEY must be a base64-encoded 32-byte key.',
    )
  }
  return key
}

function decodeBase64(value, expectedLength) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    throw new Error('Stored credential could not be decrypted.')
  }
  const decoded = Buffer.from(value, 'base64')
  if (decoded.toString('base64') !== value ||
    (expectedLength !== undefined && decoded.length !== expectedLength)) {
    throw new Error('Stored credential could not be decrypted.')
  }
  return decoded
}

export function encryptCredentialSecret(secret) {
  const key = parseCredentialEncryptionKey(
    process.env.CREDENTIAL_ENCRYPTION_KEY,
  )
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const plaintext = Buffer.from(JSON.stringify(secret), 'utf8')
  const ciphertext = Buffer.concat([
    cipher.update(plaintext),
    cipher.final(),
  ])
  return {
    secretCiphertext: ciphertext.toString('base64'),
    secretIv: iv.toString('base64'),
    secretAuthTag: cipher.getAuthTag().toString('base64'),
    encryptionVersion: CREDENTIAL_ENCRYPTION_VERSION,
  }
}

export function decryptCredentialSecret(encrypted) {
  if (encrypted?.encryptionVersion !== CREDENTIAL_ENCRYPTION_VERSION) {
    throw new Error('Stored credential uses an unsupported encryption version.')
  }

  try {
    const key = parseCredentialEncryptionKey(
      process.env.CREDENTIAL_ENCRYPTION_KEY,
    )
    const iv = decodeBase64(encrypted.secretIv, 12)
    const ciphertext = decodeBase64(encrypted.secretCiphertext)
    const authTag = decodeBase64(encrypted.secretAuthTag, 16)
    const decipher = createDecipheriv('aes-256-gcm', key, iv)
    decipher.setAuthTag(authTag)
    const plaintext = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ])
    return JSON.parse(plaintext.toString('utf8'))
  } catch {
    throw new Error('Stored credential could not be decrypted.')
  }
}
