// 3555: Aktivér hænger ikke under busy, og afvisning under afventende aktivering får en dansk besked.
import test from 'node:test'
import assert from 'node:assert/strict'
import { openPortalPlan } from './portalModel.mjs'
import { startPlanActivation, readActivationState } from './activation.mjs'
import { syntheticTables, tableNames, flush } from './activation.fixture.mjs'
import { memoryStorage } from './portal.fixture.mjs'
import { FOODS } from '../foedevarer/index.mjs'

const scope = { athleteId: 'synthetic-athlete', date: '2026-11-05' }
function editor(storage = memoryStorage()) {
  const controller = openPortalPlan({ enabled: true, coachId: 'synthetic-coach',
    athlete: { id: scope.athleteId, protein_target: 120 }, date: scope.date, storage: () => storage,
    template: [{ id: 'meal', name: 'Synthetic meal', items: [{ foodId: FOODS[0].id, grams: 100 }] }] }).controller
  return { controller, storage }
}
async function saved(c) {
  c.set('maintenanceKcal', 2400); c.set('fat', 70)
  assert.equal(c.generate(), true); assert.equal(await c.save(), true)
}

test('checkActivation under busy kører, når busy slipper', async () => {
  const f = syntheticTables(), { controller: c } = editor(); await saved(c)
  assert.equal(c.editGrams(0, 0, 150), true)
  const adapter = { activate: async () => { throw Error('ikke brugt') }, check: () => readActivationState({ client: f.client, ...scope }) }
  const pending = c.save()
  assert.equal(c.snapshot().busy, 'save')
  c.setActivationAdapter(adapter)
  assert.equal(await c.checkActivation(), false)
  await pending; await flush(); await flush()
  assert.equal(c.snapshot().busy, null)
  assert.equal(c.snapshot().activationState, 'ready')
  assert.equal(c.snapshot().canPublish, true)
})

test('afvisning under afventende aktivering giver én dansk besked', async () => {
  const f = syntheticTables({ lost: tableNames[2] }), { controller: c } = editor(); await saved(c)
  const stop = startPlanActivation({ controller: c, ...scope, client: f.client }); await flush(); await flush()
  assert.equal(await c.activate(), false)
  assert.equal(c.snapshot().activationPending, true)
  c.setActivationAdapter(null); stop()
  assert.equal(c.editGrams(0, 0, 200), false)
  assert.match(c.snapshot().error, /Aktiveringen afventer bekræftelse/)
  assert.equal(await c.save(), false)
  assert.match(c.snapshot().error, /Aktiveringen afventer bekræftelse/)
})
