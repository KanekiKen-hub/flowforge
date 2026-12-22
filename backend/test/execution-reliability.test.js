import test from 'node:test'
import assert from 'node:assert/strict'

import { executeHttpRequest } from '../src/execution/httpRequestExecutor.js'
import {
  cancelActiveExecution,
  registerExecutionController,
  unregisterExecutionController,
} from '../src/execution/executionController.js'

test('bounded HTTP retry retries network failures and records attempts', async () => {
  let attempts = 0
  const result = await executeHttpRequest({
    method: 'GET',
    url: 'https://api.example.com/retry',
    timeout: 1000,
    retries: {
      maxAttempts: 3,
      initialDelayMs: 0,
      maxDelayMs: 10,
      multiplier: 2,
      retryableStatuses: [503],
    },
  }, {}, {
    validateResolvedHost: async () => '203.0.113.10',
    requestOnce: async () => {
      attempts += 1
      if (attempts < 3) {
        throw { code: 'ECONNRESET' }
      }
      return {
        status: 200,
        statusText: 'OK',
        headers: { 'content-type': 'application/json' },
        bytes: 15,
        body: Buffer.from('{"ok":true}'),
      }
    },
  })

  assert.equal(attempts, 3)
  assert.equal(result.body.ok, true)
  assert.equal(result.attempts.length, 3)
})

test('retryable status and non-retryable status behavior', async () => {
  let retryStatusAttempts = 0
  const retryable = await executeHttpRequest({
    method: 'GET',
    url: 'https://api.example.com/status',
    retries: {
      maxAttempts: 2,
      initialDelayMs: 0,
      maxDelayMs: 1,
      retryableStatuses: [503],
    },
  }, {}, {
    validateResolvedHost: async () => '203.0.113.10',
    requestOnce: async () => {
      retryStatusAttempts += 1
      return {
        status: retryStatusAttempts === 1 ? 503 : 200,
        statusText: retryStatusAttempts === 1 ? 'Unavailable' : 'OK',
        headers: { 'content-type': 'application/json' },
        bytes: 2,
        body: Buffer.from('{}'),
      }
    },
  })
  assert.equal(retryable.status, 200)
  assert.equal(retryStatusAttempts, 2)

  let noRetryAttempts = 0
  await assert.rejects(
    executeHttpRequest({
      method: 'GET',
      url: 'https://api.example.com/status',
      retries: {
        maxAttempts: 4,
        initialDelayMs: 0,
        retryableStatuses: [503],
      },
    }, {}, {
      validateResolvedHost: async () => '203.0.113.10',
      requestOnce: async () => {
        noRetryAttempts += 1
        return {
          status: 400,
          statusText: 'Bad Request',
          headers: {},
          bytes: 2,
          body: Buffer.from('{}'),
        }
      },
    }),
    /returned 400/,
  )
  assert.equal(noRetryAttempts, 1)
})

test('retry backoff cancellation aborts active HTTP controller', async () => {
  const executionId = 'reliability-cancel-test'
  const controller = registerExecutionController(executionId)
  let released = false
  const promise = executeHttpRequest({
    method: 'GET',
    url: 'https://api.example.com/retry-delay',
    retries: {
      maxAttempts: 3,
      initialDelayMs: 500,
      maxDelayMs: 500,
      retryableStatuses: [503],
    },
  }, {}, {
    signal: controller.signal,
    validateResolvedHost: async () => '203.0.113.10',
    requestOnce: async () => ({
      status: 503,
      statusText: 'Unavailable',
      headers: {},
      bytes: 2,
      body: Buffer.from('{}'),
    }),
  })

  setTimeout(() => {
    const cancelled = cancelActiveExecution(executionId)
    assert.equal(cancelled, true)
  }, 5)

  await assert.rejects(promise, (error) => {
    released = error?.statusCode === 499
    return released
  })
  assert.equal(released, true)
  unregisterExecutionController(executionId)
})

test('HTTP in-flight request receives abort signal', async () => {
  const executionId = 'in-flight-cancel-test'
  const controller = registerExecutionController(executionId)
  let sawAbortSignal = false
  const promise = executeHttpRequest({
    method: 'GET',
    url: 'https://api.example.com/slow',
  }, {}, {
    signal: controller.signal,
    validateResolvedHost: async () => '203.0.113.10',
    requestOnce: async (_options, _address) => {
      sawAbortSignal = _options.signal instanceof AbortSignal
      cancelActiveExecution(executionId)
      throw { statusCode: 499, message: 'HTTP Request was cancelled.' }
    },
  })

  await assert.rejects(promise, (error) => error?.statusCode === 499)
  assert.equal(sawAbortSignal, true)
  unregisterExecutionController(executionId)
})
