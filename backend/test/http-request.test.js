import test from 'node:test'
import assert from 'node:assert/strict'

import {
  buildRequestOptions,
  executeHttpRequest,
  isBlockedAddress,
  validateHttpUrl,
} from '../src/execution/httpRequestExecutor.js'
import { resolveDynamicValue } from '../src/execution/dynamicResolver.js'
import { executeNode } from '../src/execution/nodeExecutor.js'

test('HTTP request configuration validates method and URL', () => {
  assert.doesNotThrow(() => buildRequestOptions({
    method: 'POST',
    url: 'https://api.example.com/orders',
    headers: [],
    queryParams: [],
    body: '{}',
    timeout: 1000,
  }, {}))

  assert.throws(
    () => buildRequestOptions({
      method: 'TRACE',
      url: 'https://api.example.com/orders',
    }, {}),
    /Unsupported HTTP Request method/,
  )
  assert.throws(
    () => buildRequestOptions({
      method: 'GET',
      url: 'not a url',
    }, {}),
    /invalid/i,
  )
})

test('dynamic resolver supports trigger and node variables with type preservation', () => {
  const context = {
    trigger: { orderId: 123, customer: 'John', amount: 2500 },
    nodes: {
      'http-1': { status: 201, body: { ok: true } },
    },
  }

  assert.equal(resolveDynamicValue('{{trigger.orderId}}', context), 123)
  assert.equal(
    resolveDynamicValue('{{trigger.customer}}', context),
    'John',
  )
  assert.equal(
    resolveDynamicValue('{{nodes.http-1.body.ok}}', context),
    true,
  )
  assert.equal(
    resolveDynamicValue('{{http-1.body.status}}', {
      ...context,
      nodes: { 'http-1': { body: { status: 201 } } },
    }),
    201,
  )
  assert.throws(
    () => resolveDynamicValue('{{trigger.missing}}', context),
    /Missing variable reference/,
  )
  assert.throws(
    () => resolveDynamicValue('{{trigger.orderId.js}}', context),
    /Missing variable/,
  )
})

test('SSRF protections block loopback, private, link-local, metadata and schemes', () => {
  assert.equal(isBlockedAddress('127.0.0.1'), true)
  assert.equal(isBlockedAddress('10.0.0.5'), true)
  assert.equal(isBlockedAddress('172.16.2.3'), true)
  assert.equal(isBlockedAddress('192.168.1.1'), true)
  assert.equal(isBlockedAddress('169.254.169.254'), true)
  assert.equal(isBlockedAddress('::1'), true)
  assert.equal(isBlockedAddress('fe80::1'), true)
  assert.equal(isBlockedAddress('fd00::1'), true)

  assert.throws(
    () => validateHttpUrl('http://127.0.0.1/test'),
    /blocked/i,
  )
  assert.throws(
    () => validateHttpUrl('http://169.254.169.254/latest/meta-data'),
    /blocked/i,
  )
  assert.throws(
    () => validateHttpUrl('file:///etc/passwd'),
    /HTTP or HTTPS/,
  )
})

test('HTTP executor parses JSON, text and empty successful responses', async () => {
  const dependencies = {
    validateResolvedHost: async () => '203.0.113.10',
  }

  const json = await executeHttpRequest({
    method: 'POST',
    url: 'https://api.example.com/orders',
    headers: { Authorization: 'Bearer test-header' },
    queryParams: { view: 'full' },
    body: '{"orderId":"{{trigger.orderId}}"}',
    timeout: 1000,
  }, {
    trigger: { orderId: 123 },
  }, {
    ...dependencies,
    requestOnce: async () => ({
      status: 200,
      statusText: 'OK',
      headers: { 'content-type': 'application/json' },
      body: Buffer.from('{"received":123}'),
      redirectCount: 0,
    }),
  })
  assert.deepEqual(json.body, { received: 123 })
  assert.equal(json.status, 200)

  const text = await executeHttpRequest({
    method: 'GET',
    url: 'https://api.example.com/status',
  }, {}, {
    ...dependencies,
    requestOnce: async () => ({
      status: 200,
      statusText: 'OK',
      headers: { 'content-type': 'text/plain' },
      body: Buffer.from('healthy'),
    }),
  })
  assert.equal(text.body, 'healthy')

  const empty = await executeHttpRequest({
    method: 'DELETE',
    url: 'https://api.example.com/orders/123',
  }, {}, {
    ...dependencies,
    requestOnce: async () => ({
      status: 204,
      statusText: 'No Content',
      headers: {},
      body: Buffer.alloc(0),
    }),
  })
  assert.equal(empty.body, null)
})

test('HTTP executor rejects non-2xx, timeout, network and oversize responses', async () => {
  const dependencies = {
    validateResolvedHost: async () => '203.0.113.10',
  }

  await assert.rejects(
    executeHttpRequest({
      method: 'GET',
      url: 'https://api.example.com/failure',
    }, {}, {
      ...dependencies,
      requestOnce: async () => ({
        status: 500,
        statusText: 'Server Error',
        headers: {},
        body: Buffer.from('failure'),
      }),
    }),
    /returned 500/,
  )

  await assert.rejects(
    executeHttpRequest({
      method: 'GET',
      url: 'https://api.example.com/timeout',
      timeout: 100,
    }, {}, {
      ...dependencies,
      requestOnce: async () => {
        throw { statusCode: 504, message: 'HTTP Request timed out.' }
      },
    }),
    (error) => error?.statusCode === 504,
  )

  await assert.rejects(
    executeHttpRequest({
      method: 'GET',
      url: 'https://api.example.com/network',
    }, {}, {
      ...dependencies,
      requestOnce: async () => {
        throw { code: 'ECONNRESET' }
      },
    }),
    /network error/,
  )

  await assert.rejects(
    executeHttpRequest({
      method: 'GET',
      url: 'https://api.example.com/large',
    }, {}, {
      ...dependencies,
      requestOnce: async () => ({
        status: 200,
        statusText: 'OK',
        headers: {},
        bytes: 1_000_001,
        body: Buffer.alloc(0),
      }),
    }),
    /size limit/,
  )
})

test('HTTP redirects to blocked destinations are rejected', async () => {
  await assert.rejects(
    executeHttpRequest({
      method: 'GET',
      url: 'https://api.example.com/start',
    }, {}, {
      validateResolvedHost: async () => '203.0.113.10',
      requestOnce: async () => ({
        status: 302,
        statusText: 'Found',
        headers: { location: 'http://127.0.0.1/admin' },
        body: Buffer.alloc(0),
      }),
    }),
    /blocked/i,
  )
})

test('HTTP action output is available to downstream execution context', async () => {
  const node = {
    id: 'http-node',
    type: 'action',
    config: {
      actionType: 'http-request',
      method: 'POST',
      url: 'https://api.example.com/orders',
      headers: [],
      queryParams: [],
      body: '{"orderId":"{{trigger.orderId}}"}',
      timeout: 1000,
    },
  }
  const result = await executeNode(
    node,
    { orderId: 123 },
    { trigger: { orderId: 123 }, nodes: {} },
    {
      httpRequestExecutor: {
        validateResolvedHost: async () => '203.0.113.10',
        requestOnce: async () => ({
          status: 200,
          statusText: 'OK',
          headers: { 'content-type': 'application/json' },
          body: Buffer.from('{"approved":true}'),
        }),
      },
    },
  )

  assert.equal(result.output.status, 200)
  assert.equal(result.output.body.approved, true)
})
