// Ordre 3953: indkøbslisten følger planugen, ikke en rullende uge fra i dag. Faste datoer, kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createApprovedShopping } from './approvedShoppingController.mjs'
import { shoppingFixture, today as start, athleteId, tableNames } from './approvedShopping.fixture.mjs'

const dag = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const uge = Array.from({ length: 7 }, (_, i) => dag(start, i))
// Planugen er sendt: 7 dagsplaner i træk, første dag er `start`.
const sendt = () => {
  const f = shoppingFixture()
  f.data[tableNames[1]][0].effective_from = start
  uge.slice(1).forEach((d, i) => f.plan(70200 + i, d, 'godkendt', athleteId))
  return f
}
const kør = async idag => {
  const c = createApprovedShopping({ enabled: true, client: sendt().client, athleteId, today: idag })
  try { const ok = await c.load(); return { ok, s: c.snapshot() } } finally { c.dispose() }
}

test('3953 (a): dagen før planstart (søndag aften) viser hele planugen', async () => {
  const { ok, s } = await kør(dag(start, -1))
  assert.equal(ok, true)
  assert.deepEqual(s.result.dates, uge)
  assert.deepEqual(s.dates, uge)
})

test('3953 (b): midt i planugen vises de resterende dage inklusive i dag', async () => {
  const { ok, s } = await kør(uge[3])
  assert.equal(ok, true)
  assert.deepEqual(s.result.dates, uge.slice(3))
})

test('3953 (c): dagen efter planugens slut er der ingen liste som før', async () => {
  const { ok, s } = await kør(dag(uge[6], 1))
  assert.equal(ok, false)
  assert.equal(s.phase, 'no-plan')
})
