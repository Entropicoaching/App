// Ordre 4181: indkøb for en uge der starter i dag. Næste uge kan allerede være sendt; listen må ikke springe frem til den.
// Faste datoer omkring mandag 14. dec. 2026, kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createApprovedShopping } from './approvedShoppingController.mjs'
import { shoppingFixture, athleteId, tableNames } from './approvedShopping.fixture.mjs'

const MANDAG = '2026-12-14'
const dag = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const uge = start => Array.from({ length: 7 }, (_, i) => dag(start, i))
// Sendte uger: 7 dagsplaner i træk pr. uge. Første dag i første uge bruger fixturens godkendte plan med versioner.
const sendt = (...starter) => {
  const f = shoppingFixture()
  const [foerste, ...resten] = starter.flatMap(uge)
  f.data[tableNames[0]][0].valid_from = foerste
  // Som 3953: første version gælder fra planens første dag, de to næste fra dagene efter.
  f.data[tableNames[1]].forEach((v, i) => { v.effective_from = dag(foerste, i) })
  resten.forEach((d, i) => f.plan(70400 + i, d, 'godkendt', athleteId))
  return f
}
const kør = async (idag, ...starter) => {
  const c = createApprovedShopping({ enabled: true, client: sendt(...starter).client, athleteId, today: idag })
  try { const ok = await c.load(); return { ok, s: c.snapshot() } } finally { c.dispose() }
}

test('4181 (a): uge fra i dag (mandag), næste uge ikke sendt: mandag til søndag', async () => {
  const { ok, s } = await kør(MANDAG, MANDAG)
  assert.equal(ok, true)
  assert.deepEqual(s.result.dates, uge(MANDAG))
})

test('4181 (b): uge fra i dag (mandag), næste uge allerede sendt: stadig mandag til søndag, ikke næste uge', async () => {
  const { ok, s } = await kør(MANDAG, MANDAG, dag(MANDAG, 7))
  assert.equal(ok, true)
  assert.equal(s.base, MANDAG)
  assert.deepEqual(s.result.dates, uge(MANDAG))
  assert.deepEqual(s.outside, [])
})

test('4181 (c): uge fra lørdag set om mandagen viser mandag til fredag', async () => {
  const { ok, s } = await kør(MANDAG, dag(MANDAG, -2))
  assert.equal(ok, true)
  assert.deepEqual(s.result.dates, uge(MANDAG).slice(0, 5))
})

test('4181 (d): uge fra lørdag set om mandagen, næste uge (fra lørdag) sendt: mandag til fredag, springer ikke frem', async () => {
  const { ok, s } = await kør(MANDAG, dag(MANDAG, -2), dag(MANDAG, 5))
  assert.equal(ok, true)
  assert.equal(s.base, MANDAG)
  assert.deepEqual(s.result.dates, uge(MANDAG).slice(0, 5))
  assert.deepEqual(s.outside, uge(MANDAG).slice(5))
})

test('4181 (e): søndag aften, sidste dag i den gamle uge, viser stadig hele den nye uge fra mandag (3953)', async () => {
  const { ok, s } = await kør(dag(MANDAG, -1), dag(MANDAG, -7), MANDAG)
  assert.equal(ok, true)
  assert.equal(s.base, MANDAG)
  assert.deepEqual(s.result.dates, uge(MANDAG))
})

test('4181 (f): kort igangværende uge (lørdag til mandag) og næste uge fra torsdag: mandag til onsdag, ikke torsdag til onsdag', async () => {
  const f = sendt(dag(MANDAG, 3))
  ;[-2, -1, 0].forEach((n, i) => f.plan(70500 + i, dag(MANDAG, n), 'godkendt', athleteId))
  const c = createApprovedShopping({ enabled: true, client: f.client, athleteId, today: MANDAG })
  try {
    await c.load()
    const s = c.snapshot()
    assert.equal(s.base, MANDAG)
    assert.deepEqual(s.dates, uge(MANDAG).slice(0, 3))
    assert.deepEqual(s.outside, uge(MANDAG).slice(3))
  } finally { c.dispose() }
})
