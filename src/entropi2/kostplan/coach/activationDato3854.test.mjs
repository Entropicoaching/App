// 3854 (Marc 10. dec.: "ja til alle anbefalet"): Aktivér afviser startdato i fortiden og startdato før en senere plans start.
import test from 'node:test'
import assert from 'node:assert/strict'
import { openPortalPlan } from './portalModel.mjs'
import { startPlanActivation } from './activation.mjs'
import { syntheticTables, tableNames, flush } from './activation.fixture.mjs'
import { memoryStorage } from './portal.fixture.mjs'
import { FOODS } from '../foedevarer/index.mjs'

const settle = async () => { await flush(); await flush() }
async function editor(date, today) {
  const storage = memoryStorage()
  const c = openPortalPlan({ enabled: true, coachId: 'synthetic-coach', athlete: { id: 'synthetic-athlete', protein_target: 120 },
    date, today, storage: () => storage,
    template: [{ id: 'meal', name: 'Synthetic meal', items: [{ foodId: FOODS[0].id, grams: 100 }] }] }).controller
  c.set('maintenanceKcal', 2400); c.set('fat', 70); assert.equal(c.generate(), true); assert.equal(await c.save(), true)
  return c
}

test('startdato i fortiden afvises med dansk fejl og skriver intet', async () => {
  const f = syntheticTables(), c = await editor('2026-12-01', '2026-12-10')
  const stop = startPlanActivation({ controller: c, athleteId: 'synthetic-athlete', date: '2026-12-01', client: f.client }); await settle()
  try {
    assert.equal(await c.activate(), false)
    assert.match(c.snapshot().error, /Startdatoen ligger i fortiden/)
    assert.doesNotMatch(c.snapshot().message ?? '', /Planen er aktiveret/)
    for (const table of tableNames) assert.equal(f.data[table].length, 0, table)
  } finally { stop() }
})

test('startdato i dag aktiveres som før', async () => {
  const f = syntheticTables(), c = await editor('2026-12-10', '2026-12-10')
  const stop = startPlanActivation({ controller: c, athleteId: 'synthetic-athlete', date: '2026-12-10', client: f.client }); await settle()
  try {
    assert.equal(await c.activate(), true)
    assert.match(c.snapshot().message, /Planen er aktiveret for atleten/)
  } finally { stop() }
})
