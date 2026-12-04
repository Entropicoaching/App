import test from 'node:test'
import assert from 'node:assert/strict'
import { rpeOverMaal } from './rpeOverMaal.mjs'

test('rpeOverMaal: lige på og 0,5 over markeres ikke', () => {
  assert.equal(rpeOverMaal(8, 8), false)
  assert.equal(rpeOverMaal(8.5, 8), false)
})
test('rpeOverMaal: 1 over og mere markeres', () => {
  assert.equal(rpeOverMaal(9, 8), true)
  assert.equal(rpeOverMaal(10, 8), true)
})
test('rpeOverMaal: ingen plan-RPE eller ingen logget RPE markeres ikke', () => {
  assert.equal(rpeOverMaal(10, null), false)
  assert.equal(rpeOverMaal(null, 8), false)
  assert.equal(rpeOverMaal(undefined, undefined), false)
})
