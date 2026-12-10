// Ordre 3784: coachen sender en dag i den sendte uge igen midt i ugen ("Ret denne dag"). Så har to godkendte
// planer samme valid_from, og ugens slut må stadig kendes, så indkøbslisten ikke tager dage efter ugen med. Syntetisk.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createApprovedShopping } from './approvedShoppingController.mjs'
import { shoppingFixture, today, athleteId } from './approvedShopping.fixture.mjs'

const dag = n => new Date(Date.parse(today + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)

test('3784: en dag sendt to gange i ugen skjuler ikke ugens slut for indkøbslisten', async t => {
  const f = shoppingFixture()
  // Ugen er i går til om fem dage; fixturen har allerede planen for i dag.
  ;[-1, 1, 2, 3, 4, 5].forEach((n, i) => f.plan(78400 + i, dag(n), 'godkendt', athleteId))
  f.plan(78410, dag(3), 'godkendt', athleteId)
  const c = createApprovedShopping({ enabled: true, client: f.client, athleteId, today }); t.after(c.dispose)
  await c.load()
  assert.deepEqual(c.snapshot().outside, [dag(6)])
  assert.ok(!c.snapshot().dates.includes(dag(6)))
})
