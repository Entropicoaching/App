// 4426 (Marc 18. dec.: kosten "kommer med retter som der ikke er handlet ind til"): Hjem og atletens Kost i dag vælger dagens
// plan med samme læser (planAdapter.loadActive). Efter den sendte uges slut er der ingen plan, til næste uge er sendt.
// Syntetisk, ingen database, faste datoer.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createPlanAdapter } from './kostplan/planAdapter.mjs'
import { readAthletePlan } from './kostplan/atlet/dayModel.mjs'
import { readTodayPlan } from './home/today/todayRead.mjs'
import { historyFixture, athleteId, uuid } from './kostplan/dailyReference.fixture.mjs'

const plus = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
// En sendt uge: 7 dagsplaner i træk fra mandag, hver med egen godkendt version. kcal skiller ugerne ad.
function sendUge(f, mandag, start, { status = 'godkendt', kcal = 100 } = {}) {
  for (let i = 0; i < 7; i++) {
    const d = plus(mandag, i), n = start + i
    f.plan(n, d, status); f.version(100 + n, uuid(n), d, 1, kcal + i, 10); f.approve(100 + n, uuid(n), `${plus(mandag, -2)}T10:00:00.000001Z`)
  }
}
const kost = async (f, date) => readAthletePlan(await createPlanAdapter({ enabled: true, client: f.client, athleteId, date }).loadActive(), athleteId, date)
const hjem = (f, today) => readTodayPlan({ athleteId, today, client: f.client })

test('4426: en dag i ugen giver ugens dag på Hjem og Kost', async () => {
  const f = historyFixture(); sendUge(f, '2026-12-14', 1)
  const plan = await kost(f, '2026-12-16')
  assert.equal(plan?.revision, uuid(103))
  assert.equal((await hjem(f, '2026-12-16'))?.kcal, 102)
  assert.equal((await hjem(f, '2026-12-20'))?.kcal, 106)
})

test('4426: dagen efter ugens slut uden ny uge giver ingen plan på Hjem og Kost', async () => {
  const f = historyFixture(); sendUge(f, '2026-12-14', 1)
  for (const dag of ['2026-12-21', '2026-12-23', '2027-01-04']) {
    assert.equal(await kost(f, dag), null, dag)
    assert.equal(await hjem(f, dag), null, dag)
  }
})

test('4426: dagen efter ugens slut med næste uge sendt giver næste uges dag', async () => {
  const f = historyFixture(); sendUge(f, '2026-12-14', 1); sendUge(f, '2026-12-21', 11, { kcal: 300 })
  assert.equal((await kost(f, '2026-12-22'))?.revision, uuid(112))
  assert.equal((await hjem(f, '2026-12-22'))?.kcal, 301)
  assert.equal(await kost(f, '2026-12-28'), null)
})

test('4426: hul mellem ugerne giver ingen plan, også når en senere uge er sendt', async () => {
  const f = historyFixture(); sendUge(f, '2026-12-14', 1); sendUge(f, '2026-12-28', 11, { kcal: 300 })
  assert.equal(await kost(f, '2026-12-23'), null)
  assert.equal(await hjem(f, '2026-12-23'), null)
  assert.equal((await hjem(f, '2026-12-28'))?.kcal, 300)
})

test('4426: en ikke godkendt uge bruges aldrig', async () => {
  const f = historyFixture(); sendUge(f, '2026-12-14', 1); sendUge(f, '2026-12-21', 11, { status: 'kladde', kcal: 300 })
  assert.equal(await kost(f, '2026-12-22'), null)
  assert.equal(await hjem(f, '2026-12-22'), null)
  const g = historyFixture(); sendUge(g, '2026-12-14', 1)
  g.plan(30, '2026-12-16', 'kladde'); g.version(130, uuid(30), '2026-12-16', 1, 900, 10); g.approve(130, uuid(30), '2026-12-15T10:00:00.000001Z')
  assert.equal((await kost(g, '2026-12-16'))?.revision, uuid(103))
  assert.equal((await hjem(g, '2026-12-16'))?.kcal, 102)
})

test('4426: en enkelt plan (manuel aktivering) gælder videre som før', async () => {
  const f = historyFixture()
  f.plan(1, '2026-12-10'); f.version(101, uuid(1), '2026-12-10', 1, 100, 10); f.approve(101, uuid(1), '2026-12-09T10:00:00.000001Z')
  assert.equal((await kost(f, '2026-12-22'))?.revision, uuid(101))
  assert.equal((await hjem(f, '2026-12-22'))?.kcal, 100)
})
