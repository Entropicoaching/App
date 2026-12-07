import test from 'node:test'
import assert from 'node:assert/strict'
import { purchaseNamespace, openPurchaseMarkers } from './purchaseMarkers.mjs'
import { athleteId } from './approvedShopping.fixture.mjs'

const key = `${purchaseNamespace}:${encodeURIComponent(athleteId)}`
const food = id => ({ id, preparation: 'rå', source: { citation: 'kilde', verification: 'test' } })
const keyOf = id => JSON.stringify([id, 'rå', 'kilde', 'test'])
function open(storage, today, days, planId = 'plan') {
  const foods = ['a', 'b', 'c']
  const result = { complete: true, dates: days, items: foods.map(id => ({ key: keyOf(id), grams: '0.3', preparation: 'rå' })) }
  const evidence = days.map((date, i) => ({ date, planId, versionId: `v${date}`, versionNumber: 1, effectiveFrom: "2026-11-09",
    meals: [{ portions: foods.map(id => ({ grams: .1, food: food(id) })) }] }))
  return openPurchaseMarkers({ athleteId, today, result, evidence, storage: () => storage })
}
const memory = () => { let raw = null; return { getItem: () => raw, setItem: (k, v) => { assert.equal(k, key); raw = v } } }

test('afkrydsning holder over et doegnskifte i samme uge og nulstilles ved ny uge eller ny plan', () => {
  const s = memory()
  open(s, '2026-11-09', ['2026-11-09', '2026-11-10', '2026-11-11']).set(1, true)
  // tirsdag, samme uge: vinduet er gledet en dag
  assert.deepEqual(open(s, '2026-11-10', ['2026-11-10', '2026-11-11', '2026-11-12']).snapshot().bought, [1])
  // soendag, stadig samme mandag-til-soendag uge
  assert.deepEqual(open(s, '2026-11-15', ['2026-11-15']).snapshot().bought, [1])
  // ny uge: tom liste
  assert.deepEqual(open(s, '2026-11-16', ['2026-11-16', '2026-11-17']).snapshot().bought, [])
  // ny plan paa en dag, der gaelder begge: tom liste
  assert.deepEqual(open(s, '2026-11-10', ['2026-11-10', '2026-11-11'], 'ny-plan').snapshot().bought, [])
})

test('gammel post med dagsnoegle giver ingen fejl', () => {
  const s = memory(), m = open(s, '2026-11-11', ['2026-11-11']); m.set(0, true)
  const old = JSON.parse(s.getItem()); const scope = JSON.parse(old.scope); scope[1] = '2026-11-10'
  s.setItem(key, JSON.stringify({ ...old, scope: JSON.stringify(scope) }))
  assert.doesNotThrow(() => open(s, '2026-11-12', ['2026-11-12']).snapshot())
})

test('en hel uge paa syv dage gemmes og genlaeses', () => {
  const s = memory(), uge = Array.from({ length: 7 }, (_, i) => `2026-11-${String(9 + i).padStart(2, '0')}`)
  open(s, '2026-11-09', uge).set(2, true)
  assert.deepEqual(open(s, '2026-11-09', uge).snapshot(), { bought: [2], persistent: true })
})
