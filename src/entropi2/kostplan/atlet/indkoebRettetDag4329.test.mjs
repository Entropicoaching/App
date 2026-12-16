// Ordre 4329: coachen retter i dag med Generér og Aktivér; det giver en ny plan med samme startdag som ugens plan.
// Indkøbslisten skal stadig kende den sendte uge og tage hele ugen fra i dag (før: kun de 7 nyeste planstarter blev
// læst, dubletten gav 6 forskellige dage, ugen blev ikke genkendt, og listen tog i morgen og to dage til, så den
// rettede dag faldt af, også på familiens fælles liste). Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createApprovedShopping } from './approvedShoppingController.mjs'
import { shoppingFixture, snapshot, today, athleteId, tableNames, uuid } from './approvedShopping.fixture.mjs'

const dag = n => new Date(Date.parse(today + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
// Ugen blev sendt fra i går til og med dag 5; coachen retter i dag midt i ugen.
const uge = [0, 1, 2, 3, 4, 5].map(dag)

function rettetUge() {
  const f = shoppingFixture()
  f.data[tableNames[1]][0].effective_from = today
  ;[-1, 1, 2, 3, 4, 5].forEach((n, i) => f.plan(70200 + i, dag(n), 'godkendt', athleteId))
  // Den rettede dag: en ny plan i dag med sin egen version, godkendt senere end ugen.
  const rettet = f.plan(70300, today, 'godkendt', athleteId)
  f.data[tableNames[1]].push({ id: uuid(70301), plan_id: rettet.id, version_no: 1, effective_from: today, portion_guidance: null, ...structuredClone(snapshot(5)) })
  f.approve(70301, rettet.id, today + 'T12:00:00Z', athleteId)
  return f
}

test('4329: en rettet dag i dag (to planer samme startdag) holder resten af ugen fra i dag på indkøbslisten', async t => {
  const f = rettetUge(), c = createApprovedShopping({ enabled: true, client: f.client, athleteId, today }); t.after(c.dispose)
  assert.equal(await c.load(), true)
  const result = c.snapshot().result
  assert.deepEqual(result.dates, uge)
  // I dag tæller den rettede version (5 gange gram), ikke ugens gamle.
  assert.equal(result.days[0].versionId, uuid(70301))
})
