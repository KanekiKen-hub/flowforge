import test from 'node:test'
import assert from 'node:assert/strict'

import {
  executeTransformations,
  validateJsonPath,
} from '../src/execution/transformationEngine.js'
import { executeNode } from '../src/execution/nodeExecutor.js'

test('set, rename, remove, copy fields and operation ordering', () => {
  const result = executeTransformations(
    { customerName: 'John Doe', keep: true },
    [
      { type: 'rename-field', from: 'customerName', to: 'customer.name' },
      { type: 'set-field', path: 'customer.title', value: 'Mr' },
      { type: 'copy-field', from: 'customer.name', to: 'displayName' },
      { type: 'remove-field', path: 'keep' },
    ],
  )

  assert.equal(result.customer.name, 'John Doe')
  assert.equal(result.customer.title, 'Mr')
  assert.equal(result.displayName, 'John Doe')
  assert.equal('keep' in result, false)
  assert.equal('customerName' in result, false)
})

test('concatenate preserves separator and arithmetic operations', () => {
  const concatenated = executeTransformations(
    { firstName: 'John', lastName: 'Doe' },
    [
      {
        type: 'concatenate',
        values: ['{{trigger.firstName}}', '{{trigger.lastName}}'],
        separator: ' ',
        path: 'fullName',
      },
    ],
    { trigger: { firstName: 'John', lastName: 'Doe' } },
  )
  assert.equal(concatenated.fullName, 'John Doe')

  const arithmetic = executeTransformations(
    {},
    [
      { type: 'arithmetic', operation: 'add', left: 10, right: 5, path: 'sum' },
      { type: 'arithmetic', operation: 'multiply', left: '{{trigger.two}}', right: 4, path: 'product' },
    ],
    { trigger: { two: 2 } },
  )
  assert.equal(arithmetic.sum, 15)
  assert.equal(arithmetic.product, 8)
  assert.throws(
    () => executeTransformations({}, [
      { type: 'arithmetic', operation: 'divide', left: 10, right: 0, path: 'bad' },
    ]),
    /Division by zero/,
  )
  assert.throws(
    () => executeTransformations({}, [
      { type: 'arithmetic', operation: 'subtract', left: 'ten', right: 2, path: 'bad' },
    ]),
    /finite numbers/,
  )
})

test('string operations support uppercase, lowercase, trim, replace and substring', () => {
  const result = executeTransformations(
    { text: '  John DOE  ' },
    [
      { type: 'string-operation', operation: 'trim', value: '{{trigger.text}}', path: 'trimmed' },
      { type: 'string-operation', operation: 'uppercase', value: 'John Doe', path: 'upper' },
      { type: 'string-operation', operation: 'lowercase', value: 'John Doe', path: 'lower' },
      { type: 'string-operation', operation: 'replace', value: 'John Doe', find: 'Doe', replacement: 'Smith', path: 'replaced' },
      { type: 'string-operation', operation: 'substring', value: 'John Doe', start: 0, end: 4, path: 'part' },
    ],
    { trigger: { text: '  John DOE  ' } },
  )

  assert.equal(result.trimmed, 'John DOE')
  assert.equal(result.upper, 'JOHN DOE')
  assert.equal(result.lower, 'john doe')
  assert.equal(result.replaced, 'John Smith')
  assert.equal(result.part, 'John')
})

test('array operations support filter, map, first, last and count', () => {
  const result = executeTransformations(
    { items: [
      { name: 'A', amount: 50 },
      { name: 'B', amount: 150 },
      { name: 'C', amount: 1200 },
    ] },
    [
      { type: 'array-operation', operation: 'filter', source: '{{trigger.items}}', field: 'amount', operator: 'greater-than', value: 100, path: 'filtered' },
      { type: 'array-operation', operation: 'map', source: '{{trigger.items}}', field: 'name', path: 'names' },
      { type: 'array-operation', operation: 'first', source: '{{trigger.items}}', path: 'first' },
      { type: 'array-operation', operation: 'last', source: '{{trigger.items}}', path: 'last' },
      { type: 'array-operation', operation: 'count', source: '{{trigger.items}}', path: 'count' },
    ],
    { trigger: { items: [
      { name: 'A', amount: 50 },
      { name: 'B', amount: 150 },
      { name: 'C', amount: 1200 },
    ] } },
  )

  assert.deepEqual(result.filtered.map((item) => item.name), ['B', 'C'])
  assert.deepEqual(result.names, ['A', 'B', 'C'])
  assert.equal(result.first.name, 'A')
  assert.equal(result.last.name, 'C')
  assert.equal(result.count, 3)
})

test('build object and conditional value use execution context safely', () => {
  const result = executeTransformations(
    {},
    [
      {
        type: 'build-object',
        fields: {
          orderId: '{{trigger.orderId}}',
          customerName: '{{trigger.customer.name}}',
        },
        path: 'summary',
      },
      {
        type: 'conditional-value',
        condition: {
          field: '{{trigger.amount}}',
          operator: 'greater-than',
          value: 1000,
        },
        trueValue: 'priority',
        falseValue: 'standard',
        path: 'tier',
      },
    ],
    { trigger: { orderId: 123, customer: { name: 'John' }, amount: 2500 } },
  )

  assert.deepEqual(result.summary, { orderId: 123, customerName: 'John' })
  assert.equal(result.tier, 'priority')
})

test('missing variables, invalid operations and prototype paths are rejected', () => {
  assert.throws(
    () => executeTransformations({}, [
      { type: 'set-field', path: 'value', value: '{{trigger.missing}}' },
    ]),
    /Missing variable reference/,
  )
  assert.throws(
    () => executeTransformations({}, [
      { type: 'unknown-operation' },
    ]),
    /Unsupported transformation operation/,
  )
  assert.throws(
    () => executeTransformations({}, [
      { type: 'set-field', path: '__proto__.polluted', value: true },
    ]),
    /invalid segment/,
  )
  assert.throws(
    () => executeTransformations({}, [
      { type: 'set-field', path: 'constructor.prototype', value: true },
    ]),
    /invalid segment/,
  )
  assert.throws(
    () => validateJsonPath('safe..path'),
    /invalid segment/,
  )
})

test('transformation action is integrated with node execution', async () => {
  const result = await executeNode(
    {
      id: 'transform-1',
      type: 'action',
      config: {
        actionType: 'transform',
        operations: [
          { type: 'set-field', path: 'customerName', value: '{{trigger.customer.name}}' },
          { type: 'arithmetic', operation: 'multiply', left: '{{trigger.amount}}', right: 2, path: 'doubleAmount' },
        ],
      },
    },
    { existing: true },
    { trigger: { customer: { name: 'John' }, amount: 2500 } },
  )

  assert.equal(result.output.customerName, 'John')
  assert.equal(result.output.doubleAmount, 5000)
  assert.equal(result.output.existing, true)
})
