import dns from 'node:dns/promises'
import http from 'node:http'
import https from 'node:https'

import { createHttpError } from '../utils/httpError.js'
import { resolveDynamicValue } from './dynamicResolver.js'

const SUPPORTED_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'])
const DEFAULT_TIMEOUT_MS = 10_000
const MAX_TIMEOUT_MS = 30_000
const MAX_RESPONSE_BYTES = 1_000_000
const MAX_REQUEST_BYTES = 1_000_000

function isPrivateIpv4(address) {
  const parts = address.split('.').map(Number)
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) ||
    part < 0 || part > 255)) return false
  const [a, b, c] = parts
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 192 && b === 0 && c === 0) ||
    (a === 192 && b === 0 && c === 2) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113) ||
    a >= 224
  )
}

function isPrivateIpv6(address) {
  const normalized = address.toLowerCase().split('%')[0]
  if (normalized === '::1' || normalized === '::' ||
    normalized.startsWith('fe8') ||
    normalized.startsWith('fe9') ||
    normalized.startsWith('fea') ||
    normalized.startsWith('feb') ||
    normalized.startsWith('fc') ||
    normalized.startsWith('fd') ||
    normalized === '::ffff:127.0.0.1') return true

  const ipv4Match = normalized.match(/(?:^|:)ffff:(\d+\.\d+\.\d+\.\d+)$/)
  if (ipv4Match) return isPrivateIpv4(ipv4Match[1])
  return false
}

export function isBlockedAddress(address) {
  if (address.includes(':')) return isPrivateIpv6(address)
  return isPrivateIpv4(address)
}

export function validateHttpUrl(value) {
  let url
  try {
    url = new URL(value)
  } catch {
    throw createHttpError(400, 'HTTP Request URL is invalid.')
  }
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw createHttpError(400, 'HTTP Request URL must use HTTP or HTTPS.')
  }
  if (url.username || url.password) {
    throw createHttpError(400, 'HTTP Request URL must not contain credentials.')
  }

  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname === 'metadata.google.internal' ||
    hostname === 'metadata.google.internal.' ||
    hostname === 'metadata' ||
    hostname.endsWith('.internal')
  ) {
    throw createHttpError(400, 'HTTP Request URL is blocked by SSRF protection.')
  }
  if (/^[0-9a-f:.]+$/i.test(hostname) && isBlockedAddress(hostname)) {
    throw createHttpError(400, 'HTTP Request URL is blocked by SSRF protection.')
  }
  return url
}

async function validateResolvedHost(url) {
  const hostname = url.hostname.replace(/^\[|\]$/g, '')
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname) ||
    /^[0-9a-f:]+$/i.test(hostname)) {
    if (isBlockedAddress(hostname)) {
      throw createHttpError(400, 'HTTP Request URL is blocked by SSRF protection.')
    }
    return hostname
  }

  const resolved = []
  const [ipv4, ipv6] = await Promise.allSettled([
    dns.resolve4(hostname),
    dns.resolve6(hostname),
  ])
  if (ipv4.status === 'fulfilled') resolved.push(...ipv4.value)
  if (ipv6.status === 'fulfilled') resolved.push(...ipv6.value)
  if (resolved.length === 0) {
    try {
      const lookedUp = await dns.lookup(hostname, { all: true })
      for (const entry of lookedUp) {
        if (entry?.address) resolved.push(entry.address)
      }
    } catch {
      // Handled by empty resolved check below.
    }
  }
  if (resolved.length === 0) {
    throw createHttpError(400, 'HTTP Request hostname could not be resolved.')
  }
  for (const address of resolved) {
    if (isBlockedAddress(address)) {
      throw createHttpError(400, 'HTTP Request hostname resolves to a blocked address.')
    }
  }
  return resolved[0]
}

function resolveKeyValueEntries(value) {
  if (value === undefined || value === null) return []
  if (Array.isArray(value)) {
    return value
      .filter((item) => item && typeof item.key === 'string')
      .map((item) => [item.key, item.value])
  }
  if (typeof value === 'object') {
    return Object.entries(value)
  }
  throw createHttpError(400, 'Headers and query parameters must be key-value objects.')
}

const PROTECTED_CREDENTIAL_HEADERS = new Set([
  'authorization',
  'connection',
  'content-length',
  'cookie',
  'host',
  'keep-alive',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
])

function hasHeader(headers, name) {
  return Object.keys(headers).some((key) => key.toLowerCase() === name)
}

function applyCredential(options, credential) {
  if (!credential) return []
  if (typeof credential.value !== 'string' ||
    !Array.isArray(credential.sensitiveValues)) {
    throw createHttpError(422, 'HTTP Request credential is invalid.')
  }

  const sensitiveValues = credential.sensitiveValues.filter(
    (value) => typeof value === 'string' && value.length > 0,
  )
  if (credential.type === 'bearer') {
    if (hasHeader(options.headers, 'authorization')) {
      throw createHttpError(400, 'Remove the Authorization header before selecting a credential.')
    }
    options.headers.Authorization = `Bearer ${credential.value}`
  } else if (credential.type === 'basic') {
    if (typeof credential.username !== 'string' ||
      typeof credential.password !== 'string' ||
      hasHeader(options.headers, 'authorization')) {
      throw createHttpError(400, 'HTTP Request Basic Auth configuration is invalid.')
    }
    options.headers.Authorization =
      `Basic ${Buffer.from(`${credential.username}:${credential.password}`).toString('base64')}`
  } else if (credential.type === 'api-key-header') {
    const headerName = credential.headerName
    if (typeof headerName !== 'string' ||
      !/^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,128}$/.test(headerName)) {
      throw createHttpError(400, 'API key header name is invalid.')
    }
    const normalizedName = headerName.toLowerCase()
    if (PROTECTED_CREDENTIAL_HEADERS.has(normalizedName) ||
      normalizedName.startsWith('proxy-') ||
      normalizedName.startsWith('sec-') ||
      hasHeader(options.headers, normalizedName)) {
      throw createHttpError(400, 'API key header conflicts with a protected or configured header.')
    }
    options.headers[headerName] = credential.value
  } else if (credential.type === 'api-key-query') {
    const queryParamName = credential.queryParamName
    if (typeof queryParamName !== 'string' ||
      !queryParamName.trim() ||
      queryParamName.length > 128 ||
      /[\r\n\u0000]/.test(queryParamName) ||
      options.url.searchParams.has(queryParamName)) {
      throw createHttpError(400, 'API key query parameter conflicts with configured parameters.')
    }
    options.url.searchParams.append(queryParamName, credential.value)
  } else {
    throw createHttpError(422, 'HTTP Request authentication method is unsupported.')
  }
  return sensitiveValues
}

export function buildRequestOptions(config, context, credential) {
  const method =
    typeof config.method === 'string'
      ? config.method.trim().toUpperCase()
      : 'GET'
  if (!SUPPORTED_METHODS.has(method)) {
    throw createHttpError(400, 'Unsupported HTTP Request method.')
  }
  const configuredUrl = config.url ?? config.endpoint
  if (typeof configuredUrl !== 'string' || !configuredUrl.trim()) {
    throw createHttpError(400, 'HTTP Request URL is required.')
  }

  const url = validateHttpUrl(resolveDynamicValue(configuredUrl, context))
  const timeout = Number(config.timeout ?? DEFAULT_TIMEOUT_MS)
  if (!Number.isInteger(timeout) || timeout < 100 || timeout > MAX_TIMEOUT_MS) {
    throw createHttpError(400, 'HTTP Request timeout must be between 100 and 30000 ms.')
  }

  const resolvedHeaders = resolveKeyValueEntries(
    resolveDynamicValue(config.headers, context),
  )
  const headers = {}
  for (const [key, value] of resolvedHeaders) {
    if (!key.trim() || /[\r\n]/.test(key) || /[\r\n]/.test(String(value))) {
      throw createHttpError(400, 'HTTP Request headers contain an invalid value.')
    }
    headers[key.trim()] = String(value)
  }

  const resolvedQuery = resolveKeyValueEntries(
    resolveDynamicValue(config.queryParams ?? config.query, context),
  )
  for (const [key, value] of resolvedQuery) {
    if (!key.trim()) throw createHttpError(400, 'HTTP query parameter names are required.')
    url.searchParams.append(key, String(value))
  }

  let body
  if (method !== 'GET' && config.body !== undefined && config.body !== null) {
    const resolvedBody = resolveDynamicValue(config.body, context)
    if (typeof resolvedBody === 'string') {
      const trimmed = resolvedBody.trim()
      if (trimmed) {
        try {
          body = JSON.stringify(JSON.parse(trimmed))
        } catch {
          throw createHttpError(400, 'HTTP Request JSON body is invalid.')
        }
      }
    } else {
      body = JSON.stringify(resolvedBody)
    }
    if (Buffer.byteLength(body, 'utf8') > MAX_REQUEST_BYTES) {
      throw createHttpError(413, 'HTTP Request body is too large.')
    }
    if (!Object.keys(headers).some((key) => key.toLowerCase() === 'content-type')) {
      headers['Content-Type'] = 'application/json'
    }
  }

  const options = { method, url, headers, body, timeout }
  options.sensitiveValues = applyCredential(options, credential)
  return options
}

function requestOnce(options, pinnedAddress, redirectCount = 0) {
  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) {
      reject(createHttpError(499, 'HTTP Request was cancelled.'))
      return
    }
    const transport = options.url.protocol === 'https:' ? https : http
    const request = transport.request({
      protocol: options.url.protocol,
      hostname: pinnedAddress,
      port: options.url.port || undefined,
      path: `${options.url.pathname}${options.url.search}`,
      method: options.method,
      headers: {
        ...options.headers,
        Host: options.url.host,
      },
      lookup: (_hostname, _all, callback) => callback(null, pinnedAddress,
        pinnedAddress.includes(':') ? 6 : 4),
      servername: options.url.hostname,
      rejectUnauthorized: true,
      signal: options.signal,
    }, (response) => {
      const chunks = []
      let size = 0
      response.on('data', (chunk) => {
        size += chunk.length
        if (size > MAX_RESPONSE_BYTES) {
          request.destroy(createHttpError(413, 'HTTP response exceeded the size limit.'))
          return
        }
        chunks.push(chunk)
      })
      response.on('end', () => {
        resolve({
          status: response.statusCode,
          statusText: response.statusMessage || '',
          headers: Object.fromEntries(
            Object.entries(response.headers).map(([key, value]) =>
              [key, Array.isArray(value) ? value.join(', ') : String(value)],
            ),
          ),
          bytes: size,
          body: Buffer.concat(chunks),
          redirectCount,
        })
      })
    })

    request.setTimeout(options.timeout, () => {
      request.destroy(createHttpError(504, 'HTTP Request timed out.'))
    })
    request.on('error', (error) => reject(error))
    if (options.body) request.write(options.body)
    request.end()
  })
}

function redactString(value, sensitiveValues) {
  let redacted = value
  for (const secret of sensitiveValues) {
    for (const candidate of [
      secret,
      encodeURIComponent(secret),
      Buffer.from(secret, 'utf8').toString('base64'),
    ]) {
      if (candidate) redacted = redacted.split(candidate).join('[REDACTED]')
    }
  }
  return redacted
}

function redactValue(value, sensitiveValues) {
  if (typeof value === 'string') return redactString(value, sensitiveValues)
  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item, sensitiveValues))
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        redactString(key, sensitiveValues),
        redactValue(item, sensitiveValues),
      ]),
    )
  }
  return value
}

async function parseResponse(response, sensitiveValues) {
  if (response.body.length === 0) {
    return redactValue({
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
      body: null,
    }, sensitiveValues)
  }
  const contentType = response.headers['content-type'] || ''
  const text = response.body.toString('utf8')
  if (contentType.includes('json')) {
    try {
      return redactValue({
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
        body: JSON.parse(text),
      }, sensitiveValues)
    } catch {
      throw createHttpError(502, 'HTTP response contained malformed JSON.')
    }
  }
  return redactValue({
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
    body: text,
  }, sensitiveValues)
}

export async function executeHttpRequest(config, context = {}, dependencies = {}) {
  const options = buildRequestOptions(config, context, dependencies.credential)
  let currentUrl = options.url
  let redirectCount = 0
  const resolveHost =
    dependencies.validateResolvedHost || validateResolvedHost
  const sendRequest =
    dependencies.requestOnce || requestOnce
  const signal = dependencies.signal
  const retryConfig = {
    maxAttempts: Number.isInteger(config.retries?.maxAttempts)
      ? Math.min(Math.max(config.retries.maxAttempts, 1), 5)
      : 1,
    initialDelayMs: Number.isFinite(config.retries?.initialDelayMs)
      ? Math.min(Math.max(config.retries.initialDelayMs, 0), 30_000)
      : 1000,
    maxDelayMs: Number.isFinite(config.retries?.maxDelayMs)
      ? Math.min(Math.max(config.retries.maxDelayMs, 0), 60_000)
      : 10_000,
    multiplier: Number.isFinite(config.retries?.multiplier)
      ? Math.min(Math.max(config.retries.multiplier, 1), 10)
      : 2,
    retryableStatuses: new Set(
      Array.isArray(config.retries?.retryableStatuses)
        ? config.retries.retryableStatuses.map(Number).filter((value) =>
          Number.isInteger(value) && value >= 400 && value <= 599,
        )
        : [429, 502, 503, 504],
    ),
  }

  const attempts = []
  let attempt = 1
  let delayMs = retryConfig.initialDelayMs

  while (attempt <= retryConfig.maxAttempts) {
    if (signal?.aborted) {
      throw createHttpError(499, 'HTTP Request was cancelled.')
    }
    currentUrl = options.url
    redirectCount = 0

    try {
      while (redirectCount <= 5) {
        validateHttpUrl(currentUrl)
        const pinnedAddress = await resolveHost(currentUrl)
        if (signal?.aborted) {
          throw createHttpError(499, 'HTTP Request was cancelled.')
        }
        let response
        try {
          response = await sendRequest(
            { ...options, url: currentUrl, signal },
            pinnedAddress,
            redirectCount,
          )
        } catch (error) {
          if (error?.statusCode) throw error
          if (
            signal?.aborted ||
            error?.name === 'AbortError' ||
            error?.code === 'ABORT_ERR'
          ) {
            throw createHttpError(499, 'HTTP Request was cancelled.')
          }
          if (error?.code === 'ECONNRESET') {
            throw createHttpError(502, 'HTTP Request network error.')
          }
          if (error?.code === 'ENOTFOUND' || error?.code === 'EAI_AGAIN') {
            throw createHttpError(502, 'HTTP Request hostname could not be resolved.')
          }
          throw createHttpError(502, 'HTTP Request network error.')
        }

        if ([301, 302, 303, 307, 308].includes(response.status)) {
          const location = response.headers.location
          if (!location) break
          redirectCount += 1
          if (redirectCount > 5) {
            throw createHttpError(502, 'HTTP Request exceeded redirect limit.')
          }
          currentUrl = new URL(location, currentUrl)
          if (options.sensitiveValues.length > 0 &&
            currentUrl.origin !== options.url.origin) {
            throw createHttpError(
              502,
              'HTTP Request credential redirects must remain on the same origin.',
            )
          }
          continue
        }

        if (typeof response.bytes === 'number' &&
          response.bytes > MAX_RESPONSE_BYTES) {
          throw createHttpError(413, 'HTTP response exceeded the size limit.')
        }

        const parsed = await parseResponse(response, options.sensitiveValues)
        attempts.push({
          attempt,
          status: parsed.status,
          outcome: parsed.status >= 200 && parsed.status < 300
            ? 'SUCCESS'
            : 'FAILED',
        })

        if (parsed.status >= 200 && parsed.status < 300) {
          return { ...parsed, attempts }
        }

        if (retryConfig.retryableStatuses.has(parsed.status) &&
          attempt < retryConfig.maxAttempts) {
          await waitForRetry(delayMs, signal)
          delayMs = Math.min(
            delayMs * retryConfig.multiplier,
            retryConfig.maxDelayMs,
          )
          attempt += 1
          break
        }

        throw createHttpError(
          502,
          `HTTP Request returned ${parsed.status}${parsed.statusText ? ` ${redactString(parsed.statusText, options.sensitiveValues)}` : ''}.`,
        )
      }
    } catch (error) {
      if (error?.statusCode === 499) throw error
      if (options.sensitiveValues.length > 0 && error instanceof Error) {
        error.message = redactString(error.message, options.sensitiveValues)
      }
      if (attempt >= retryConfig.maxAttempts) throw error
      if (error?.statusCode === 400 ||
        error?.statusCode === 413 ||
        (error?.statusCode === 502 && /returned/.test(error.message))) {
        throw error
      }

      attempts.push({
        attempt,
        status: null,
        outcome: 'FAILED',
        error: error?.message,
      })
      await waitForRetry(delayMs, signal)
      delayMs = Math.min(
        delayMs * retryConfig.multiplier,
        retryConfig.maxDelayMs,
      )
      attempt += 1
    }
  }

  throw createHttpError(502, 'HTTP Request failed.')
}

function waitForRetry(delayMs, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(createHttpError(499, 'HTTP Request was cancelled.'))
      return
    }
    const timer = setTimeout(resolve, delayMs)
    if (signal) {
      signal.addEventListener('abort', () => {
        clearTimeout(timer)
        reject(createHttpError(499, 'HTTP Request was cancelled.'))
      }, { once: true })
    }
  })
}
