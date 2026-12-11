import test from 'node:test'
import assert from 'node:assert/strict'
import { purchaseNamespace, openPurchaseMarkers } from './purchaseMarkers.mjs'
import { athleteId } from './approvedShopping.fixture.mjs'

const key = `${purchaseNamespace}:${encodeURIComponent(athleteId)}`
const food = id => ({ id, preparation: 'rå', source: { citation: 'kilde', verification: 'test' } })
const keyOf = id => JSON.stringify([id, 'rå', 'kilde', 'test'])
const memory = () => { let raw = null; return { getItem: () => raw, setItem: (k, v) => { assert.equal(k, key); raw = v } } }
// Hver dag har 400 g af a og 100 g af b; grambehovet er summen over de valgte dage.
function open(storage, today, days) {
  const result = { complete: true, dates: days, items: [['a', 400], ['b', 100]].map(([id, g]) => ({ key: keyOf(id), grams: String(g * days.length), preparation: 'rå' })) }
  const evidence = days.map(date => ({ date, planId: 'plan', versionId: `v${date}`, versionNumber: 1, effectiveFrom: '2026-11-09',
    meals: [{ portions: [['a', 400], ['b', 100]].map(([id, grams]) => ({ grams, food: food(id) })) }] }))
  return openPurchaseMarkers({ athleteId, today, result, evidence, storage: () => storage })
}

test('3854: Købt nulstilles, når grambehovet stiger efter afkrydsning', () => {
  const s = memory()
  const forste = open(s, '2026-12-07', ['2026-12-07', '2026-12-08'])
  forste.set(0, true); forste.set(1, true)
  // glidende vindue med en ny dag: begge varer skal købes mere af
  assert.deepEqual(open(s, '2026-12-07', ['2026-12-07', '2026-12-08', '2026-12-09']).snapshot().bought, [])
})

test('3854: Købt bevares, når grambehovet ikke stiger', () => {
  const s = memory()
  open(s, '2026-12-07', ['2026-12-07', '2026-12-08']).set(0, true)
  // dagen i går falder ud: behovet falder, afkrydsningen holder
  assert.deepEqual(open(s, '2026-12-08', ['2026-12-08']).snapshot().bought, [0])
})
