// Ordre 3764: afkrydsninger sat søndag til den sendte kostuge, der starter mandag, holder mandag. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createApprovedShopping } from './approvedShoppingController.mjs'
import { purchaseNamespace, openPurchaseMarkers } from './purchaseMarkers.mjs'
import { historyFixture, uuid } from '../dailyReference.fixture.mjs'
import { tableNames } from '../coach/activation.fixture.mjs'
import { athleteId, snapshot } from './approvedShopping.fixture.mjs'

const plusDage = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const memory = () => { const data = new Map(); return { data, getItem: k => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v) } } }

// Søndag 2026-11-08 er sidste dag i den forrige uge; den sendte kostuge er mandag 9. til søndag 15. november.
function ugeFixture() {
  const f = historyFixture()
  for (let i = 0; i < 8; i++) {
    const date = plusDage('2026-11-08', i), parent = f.plan(71000 + i, date, 'godkendt', athleteId)
    f.data[tableNames[1]].push({ id: uuid(71100 + i), plan_id: parent.id, version_no: 1,
      effective_from: date, portion_guidance: null, ...structuredClone(snapshot(1)) })
    f.approve(71100 + i, parent.id, '2026-11-07T10:00:00Z', athleteId)
  }
  return f
}

test('3764: købt søndag til ugen, der starter mandag, står stadig som købt mandag', async t => {
  const f = ugeFixture(), storage = memory()
  const soendag = createApprovedShopping({ enabled: true, client: f.client, athleteId, today: '2026-11-08', storage: () => storage })
  t.after(soendag.dispose)
  assert.equal(await soendag.load(), true)
  const items = soendag.snapshot().result.items
  assert.equal(soendag.markBought(0, true), true)
  const koebt = items[0].key

  const mandag = createApprovedShopping({ enabled: true, client: f.client, athleteId, today: '2026-11-09', storage: () => storage })
  t.after(mandag.dispose)
  assert.equal(await mandag.load(), true)
  const nu = mandag.snapshot()
  assert.deepEqual(nu.purchases.bought.map(i => nu.result.items[i].key), [koebt])
})

test('3764: uden sendt uge og ved ny sendt uge nulstilles listen som før', () => {
  const key = `${purchaseNamespace}:${encodeURIComponent(athleteId)}`
  const food = id => ({ id, preparation: 'rå', source: { citation: 'kilde', verification: 'test' } })
  const keyOf = id => JSON.stringify([id, 'rå', 'kilde', 'test'])
  const open = (storage, today, days, weekEnd) => openPurchaseMarkers({ athleteId, today, weekEnd, storage: () => storage,
    result: { complete: true, dates: days, items: ['a', 'b'].map(id => ({ key: keyOf(id), grams: '0.2', preparation: 'rå' })) },
    evidence: days.map(date => ({ date, planId: `p${date}`, versionId: `v${date}`, versionNumber: 1, effectiveFrom: date,
      meals: [{ portions: ['a', 'b'].map(id => ({ grams: .1, food: food(id) })) }] })) })
  const uge = start => Array.from({ length: 7 }, (_, i) => plusDage(start, i))
  const s = memory()
  open(s, '2026-11-08', uge('2026-11-08'), '2026-11-15').set(1, true)
  assert.ok(s.data.has(key))
  // Ukendt sendt uge: mandagsreglen gælder som før.
  assert.deepEqual(open(s, '2026-11-09', uge('2026-11-09'), null).snapshot().bought, [])
  open(s, '2026-11-08', uge('2026-11-08'), '2026-11-15').set(1, true)
  // Ingen fælles dage i den sendte uge (listen fra torsdag 5. til den gamle uges søndag 8.): ny liste.
  const s2 = memory()
  open(s2, '2026-11-05', uge('2026-11-05').slice(0, 4), '2026-11-08').set(1, true)
  assert.deepEqual(open(s2, '2026-11-09', uge('2026-11-09'), '2026-11-15').snapshot().bought, [])
})
