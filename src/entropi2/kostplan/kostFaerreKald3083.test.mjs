import test from 'node:test'
import assert from 'node:assert/strict'
import { createPlanAdapter } from './planAdapter.mjs'
import { syntheticTables, flush } from './coach/activation.fixture.mjs'
import { readDaily, saveDaily, readTargets, appendTarget } from '../u7/dayData.mjs'
import { fakeBackend } from '../u7/fakeBackend.fixture.mjs'

// 3083: Kost åbner med færre kald. Kun syntetiske id'er og data.
const A = 'atlet-syntetisk-3083'
// Læsninger af data (skemaprøven har ingen filtre og tælles ikke).
const count = (f, table) => f.calls.filter(c => c.table === table && c.op === 'select' && c.filters.length > 0).length

test('3083: de tre skemaprøver sendes samtidig, før den første svarer', async () => {
  let release
  const gate = new Promise(resolve => { release = resolve })
  const f = syntheticTables({ async before(call) { if (call.limit === 0) await gate } })
  const pending = createPlanAdapter({ enabled: true, athleteId: 'synthetic-3083', date: '2026-11-05', client: f.client }).loadActive()
  await flush()
  assert.equal(f.calls.filter(c => c.limit === 0).length, 3)
  release()
  assert.equal(await pending, null)
  assert.equal(f.writes().length, 0)
})

test('3083: to samtidige readDaily deler ét kald; efter saveDaily læses frisk', async () => {
  const f = fakeBackend()
  const args = { client: f.client, athleteId: A, from: '2026-11-01', to: '2026-11-11' }
  const [a, b] = await Promise.all([readDaily(args), readDaily(args)])
  assert.equal(a.state, 'ready'); assert.deepEqual(a, b)
  assert.equal(count(f, 'tracking_daily_v1'), 1)
  await readDaily(args)
  assert.equal(count(f, 'tracking_daily_v1'), 1)
  assert.equal(await saveDaily({ client: f.client, athleteId: A, date: '2026-11-11', patch: { water_ml: 500 } }), 'saved')
  const after = await readDaily(args)
  assert.equal(after.rows.find(r => r.logged_date === '2026-11-11')?.water_ml, 500)
  assert.equal(count(f, 'tracking_daily_v1'), 2)
})

test('3083: to samtidige readTargets deler ét kald; efter appendTarget læses frisk', async () => {
  const f = fakeBackend()
  const args = { client: f.client, athleteIds: [A] }
  await Promise.all([readTargets(args), readTargets(args)])
  assert.equal(count(f, 'nutrition_targets_v1'), 1)
  await readTargets(args)
  assert.equal(count(f, 'nutrition_targets_v1'), 1)
  assert.equal(await appendTarget({ client: f.client, athleteId: A, day: '2026-11-11', fields: { water_ml: 3000 } }), 'saved')
  const after = await readTargets(args)
  assert.equal(after.rows.length, 1)
  // 3373: appendTarget slår først dagens egen væskerække op (ét select), før den lægger en ny; derefter læses frisk.
  assert.equal(count(f, 'nutrition_targets_v1'), 3)
})
