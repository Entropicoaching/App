import test from 'node:test'
import assert from 'node:assert/strict'
import { planMaalIDag } from './model.mjs'

const dag = (date, kcal, protein, state = 'approved') => ({ date, state, targets: { kcal, protein } })

test('2739: godkendt plan for i dag er målet, afrundet', () => {
  assert.deepEqual(planMaalIDag([dag('2026-12-01', 2400, 160), dag('2026-12-02', 2200.4, 170)], '2026-12-02'), { kcal: 2200, protein: 170 })
})
test('2739: ingen godkendt plan for i dag giver null, så profilens tal bruges', () => {
  assert.equal(planMaalIDag([dag('2026-12-02', 2200, 170, 'unknown')], '2026-12-02'), null)
  assert.equal(planMaalIDag([dag('2026-12-01', 2400, 160)], '2026-12-02'), null)
  assert.equal(planMaalIDag(undefined, '2026-12-02'), null)
})
