import test from 'node:test'
import assert from 'node:assert/strict'
import { createPlanAdapter } from './planAdapter.mjs'
import { historyFixture, athleteId, uuid } from './dailyReference.fixture.mjs'

const dag = i => new Date(Date.UTC(2026, 0, 1) + i * 86400000).toISOString().slice(0, 10)

test('loadActive kaster ikke ved 600 syntetiske dagsplaner og vaelger den nyeste', async () => {
  const f = historyFixture()
  for (let i = 0; i < 600; i++) {
    f.plan(i + 1, dag(i)); f.version(1000 + i, uuid(i + 1), dag(i), 1, 100 + i, 10)
    f.approve(1000 + i, uuid(i + 1), `${dag(i)}T10:00:00.000001Z`)
  }
  const plan = await createPlanAdapter({ enabled: true, client: f.client, athleteId, date: dag(599) }).loadActive()
  assert.equal(plan.revision, uuid(1599))
  assert.equal(plan.targets.kcal, 699)
  assert.equal(f.writes().length, 0)
})
