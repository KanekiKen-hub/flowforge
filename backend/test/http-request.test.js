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

  test('saved HTTP credentials are applied and redacted from responses', async () => {
    const cases = [
      {
        credential: {
          type: 'bearer',
          value: 'bearer-test-secret',
          sensitiveValues: ['bearer-test-secret', 'Bearer bearer-test-secret'],
        },
        expectedHeader: ['authorization', 'Bearer bearer-test-secret'],
      },
      {
        credential: {
          type: 'basic',
          value: 'user:password',
          username: 'user',
          password: 'password',
          sensitiveValues: ['user:password', 'user', 'password', 'dXNlcjpwYXNzd29yZA==', 'Basic dXNlcjpwYXNzd29yZA=='],
        },
        expectedHeader: ['authorization', 'Basic dXNlcjpwYXNzd29yZA=='],
      },
      {
        credential: {
          type: 'api-key-header',
          value: 'header-test-secret',
          headerName: 'X-Api-Key',
          sensitiveValues: ['header-test-secret'],
        },
        expectedHeader: ['x-api-key', 'header-test-secret'],
      },
      {
        credential: {
          type: 'api-key-query',
          value: 'query-test-secret',
          queryParamName: 'api_key',
          sensitiveValues: ['query-test-secret'],
        },
        expectedQuery: ['api_key', 'query-test-secret'],
      },
    ]

    for (const { credential, expectedHeader, expectedQuery } of cases) {
      let requestOptions
      const result = await executeHttpRequest({
        method: 'GET',
        url: 'https://api.example.com/data',
      }, {}, {
        credential,
        validateResolvedHost: async () => '203.0.113.10',
        requestOnce: async (options) => {
          requestOptions = options
          const echoed = expectedQuery
            ? options.url.searchParams.get(expectedQuery[0])
            : options.headers[Object.keys(options.headers).find(
              (key) => key.toLowerCase() === expectedHeader[0],
            )]
          return {
            status: 200,
            statusText: '',
            headers: { 'content-type': 'application/json' },
            bytes: 0,
            body: Buffer.from(JSON.stringify({ echoed })),
          }
        },
      })

      if (expectedHeader) {
        const actualName = Object.keys(requestOptions.headers).find(
          (key) => key.toLowerCase() === expectedHeader[0],
        )
        assert.equal(requestOptions.headers[actualName], expectedHeader[1])
      }
      if (expectedQuery) {
        assert.equal(requestOptions.url.searchParams.get(expectedQuery[0]), expectedQuery[1])
      }
      assert.equal(JSON.stringify(result).includes(credential.value), false)
    }
  })

  test('saved HTTP credentials reject protected header collisions and cross-origin redirects', async () => {
    assert.throws(
      () => buildRequestOptions({
        method: 'GET',
        url: 'https://api.example.com/data',
        headers: [{ key: 'Authorization', value: 'configured' }],
      }, {}, {
        type: 'bearer',
        value: 'saved-token',
        sensitiveValues: ['saved-token'],
      }),
      /Remove the Authorization header/,
    )
    await assert.rejects(
      executeHttpRequest({
        method: 'GET',
        url: 'https://api.example.com/data',
      }, {}, {
        credential: {
          type: 'bearer',
          value: 'redirect-token',
          sensitiveValues: ['redirect-token'],
        },
        validateResolvedHost: async () => '203.0.113.10',
        requestOnce: async () => ({
          status: 302,
          statusText: '',
          headers: { location: 'https://other.example.com/next' },
          bytes: 0,
          body: Buffer.alloc(0),
        }),
      }),
      /same origin/,
    )
  })

  test('saved HTTP credentials are redacted from remote error messages', async () => {
    const secret = 'remote-error-test-secret'
    await assert.rejects(
      executeHttpRequest({
        method: 'GET',
        url: 'https://api.example.com/data',
      }, {}, {
        credential: {
          type: 'bearer',
          value: secret,
          sensitiveValues: [secret, `Bearer ${secret}`],
        },
        validateResolvedHost: async () => '203.0.113.10',
        requestOnce: async () => ({
          status: 401,
          statusText: `Rejected ${secret}`,
          headers: {},
          bytes: 0,
          body: Buffer.alloc(0),
        }),
      }),
      (error) => {
        assert.equal(error.message.includes(secret), false)
        return true
      },
    )
  })

  test('worker node execution resolves saved credentials from nested editor configuration', async () => {
    const secret = 'worker-resolution-test-secret'
    let observedHeader
    let observedReference
    const result = await executeNode({
      type: 'action',
      config: {
        actionType: 'http-request',
        configuration: {
          method: 'GET',
          url: 'https://api.example.com/data',
          authentication: {
            mode: 'credential',
            credentialId: 'credential-id',
            authType: 'api-key-header',
            headerName: 'X-API-Key',
          },
        },
      },
    }, {}, {}, {
      resolveCredential: async (authentication) => {
        observedReference = authentication.credentialId
        return {
          type: 'api-key-header',
          value: secret,
          headerName: authentication.headerName,
          sensitiveValues: [secret],
        }
      },
      httpRequestExecutor: {
        validateResolvedHost: async () => '203.0.113.10',
        requestOnce: async (options) => {
          observedHeader = options.headers['X-API-Key']
          return {
            status: 200,
            statusText: '',
            headers: { 'content-type': 'application/json' },
            bytes: 0,
            body: Buffer.from(JSON.stringify({ received: observedHeader })),
          }
        },
      },
    })

    assert.equal(observedReference, 'credential-id')
    assert.equal(observedHeader, secret)
    assert.equal(JSON.stringify(result).includes(secret), false)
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
