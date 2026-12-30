import { prisma } from '../config/prisma.js'
import { decryptCredentialSecret, encryptCredentialSecret } from '../credentials/credentialEncryption.js'
import {
  CredentialAuthType,
  getCredentialProvider,
  listCredentialProviders,
  validateProviderSecret,
} from '../credentials/providerRegistry.js'
import { createHttpError } from '../utils/httpError.js'
import { isPlainObject } from '../utils/validation.js'

const CREDENTIAL_FIELDS = ['id', 'name', 'provider', 'createdAt', 'updatedAt']
const SECRET_FIELDS = {
  secretCiphertext: true,
  secretIv: true,
  secretAuthTag: true,
  encryptionVersion: true,
}

function serializeCredential(credential) {
  return Object.fromEntries(
    CREDENTIAL_FIELDS.map((field) => [field, credential[field]]),
  )
}

function validateId(id) {
  if (typeof id !== 'string' || !id.trim() || id.length > 191) {
    throw createHttpError(400, 'Invalid credential ID.')
  }
  return id
}

function validateName(name) {
  if (typeof name !== 'string' ||
    name.trim().length < 1 ||
    name.trim().length > 191) {
    throw createHttpError(400, 'Credential name must be between 1 and 191 characters.')
  }
  return name.trim()
}

function validateProvider(provider) {
  if (typeof provider !== 'string' || !getCredentialProvider(provider)) {
    throw createHttpError(400, 'Unsupported credential provider.')
  }
  return provider
}

function validateRequestBody(body, allowedFields) {
  if (!isPlainObject(body) ||
    Object.keys(body).some((field) => !allowedFields.includes(field))) {
    throw createHttpError(400, 'Credential request body is invalid.')
  }
}

function encryptSecretForProvider(provider, secret) {
  try {
    validateProviderSecret(provider, secret)
  } catch (error) {
    throw createHttpError(400, error.message)
  }
  return encryptCredentialSecret({ value: secret })
}

export function getCredentialProviders() {
  return listCredentialProviders()
}

export async function listCredentials(userId) {
  const credentials = await prisma.credential.findMany({
    where: { userId },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: {
      id: true,
      name: true,
      provider: true,
      createdAt: true,
      updatedAt: true,
    },
  })
  return credentials.map(serializeCredential)
}

export async function getCredential(userId, credentialId) {
  const id = validateId(credentialId)
  const credential = await prisma.credential.findFirst({
    where: { id, userId },
    select: {
      id: true,
      name: true,
      provider: true,
      createdAt: true,
      updatedAt: true,
    },
  })
  if (!credential) throw createHttpError(404, 'Credential not found.')
  return serializeCredential(credential)
}

export async function createCredential(userId, body) {
  validateRequestBody(body, ['name', 'provider', 'secret'])
  const name = validateName(body.name)
  const provider = validateProvider(body.provider)
  if (body.secret === undefined) {
    throw createHttpError(400, 'Credential secret is required.')
  }
  const encrypted = encryptSecretForProvider(provider, body.secret)
  const credential = await prisma.credential.create({
    data: {
      userId,
      name,
      provider,
      ...encrypted,
    },
    select: {
      id: true,
      name: true,
      provider: true,
      createdAt: true,
      updatedAt: true,
    },
  })
  return serializeCredential(credential)
}

export async function updateCredential(userId, credentialId, body) {
  validateRequestBody(body, ['name', 'provider', 'secret'])
  const id = validateId(credentialId)
  const current = await prisma.credential.findFirst({
    where: { id, userId },
    select: { id: true, provider: true },
  })
  if (!current) throw createHttpError(404, 'Credential not found.')

  const data = {}
  if (body.name !== undefined) data.name = validateName(body.name)
  const provider = body.provider === undefined
    ? current.provider
    : validateProvider(body.provider)
  if (provider !== current.provider && body.secret === undefined) {
    throw createHttpError(400, 'A replacement secret is required when changing providers.')
  }
  if (provider !== current.provider) data.provider = provider
  if (body.secret !== undefined) {
    Object.assign(data, encryptSecretForProvider(provider, body.secret))
  }
  if (Object.keys(data).length === 0) {
    throw createHttpError(400, 'At least one credential field is required.')
  }

  const updated = await prisma.credential.updateMany({
    where: { id, userId },
    data,
  })
  if (updated.count !== 1) throw createHttpError(404, 'Credential not found.')
  return getCredential(userId, id)
}

export async function deleteCredential(userId, credentialId) {
  const id = validateId(credentialId)
  const deleted = await prisma.credential.deleteMany({
    where: { id, userId },
  })
  if (deleted.count !== 1) throw createHttpError(404, 'Credential not found.')
}

export async function resolveCredentialForHttpRequest(userId, authentication) {
  if (!isPlainObject(authentication) || authentication.mode !== 'credential') {
    throw createHttpError(422, 'HTTP Request credential configuration is invalid.')
  }
  const id = validateId(authentication.credentialId)
  const authType = authentication.authType
  if (!Object.values(CredentialAuthType).includes(authType)) {
    throw createHttpError(422, 'HTTP Request credential configuration is invalid.')
  }

  const credential = await prisma.credential.findFirst({
    where: { id, userId },
    select: {
      provider: true,
      ...SECRET_FIELDS,
    },
  })
  if (!credential) {
    throw createHttpError(422, 'Configured credential is unavailable for this workflow.')
  }
  const provider = getCredentialProvider(credential.provider)
  if (!provider || !provider.supportedAuthTypes.includes(authType)) {
    throw createHttpError(422, 'Credential does not support the selected authentication method.')
  }

  let secret
  try {
    secret = decryptCredentialSecret(credential)
  } catch {
    throw createHttpError(500, 'Configured credential could not be decrypted.')
  }
  if (!isPlainObject(secret) || typeof secret.value !== 'string') {
    throw createHttpError(500, 'Configured credential is invalid.')
  }

  const resolved = {
    type: authType,
    value: secret.value,
    sensitiveValues: [secret.value],
  }
  if (authType === CredentialAuthType.API_KEY_HEADER) {
    resolved.headerName = authentication.headerName
  }
  if (authType === CredentialAuthType.API_KEY_QUERY) {
    resolved.queryParamName = authentication.queryParamName
  }
  if (authType === CredentialAuthType.BASIC) {
    const separator = secret.value.indexOf(':')
    if (separator <= 0 || separator === secret.value.length - 1) {
      throw createHttpError(422, 'Configured Basic Auth credential is invalid.')
    }
    const username = secret.value.slice(0, separator)
    const password = secret.value.slice(separator + 1)
    const encoded = Buffer.from(secret.value, 'utf8').toString('base64')
    resolved.username = username
    resolved.password = password
    resolved.sensitiveValues.push(
      username,
      password,
      encoded,
      `Basic ${encoded}`,
    )
  }
  if (authType === CredentialAuthType.BEARER) {
    resolved.sensitiveValues.push(`Bearer ${secret.value}`)
  }
  return resolved
}
