import test from 'node:test'
import assert from 'node:assert/strict'
import { createPlanAdapter } from './planAdapter.mjs'
import { historyFixture, athleteId, date, uuid } from './dailyReference.fixture.mjs'
import { tableNames } from './coach/activation.fixture.mjs'

// 3404: en kostuge giver én plan pr. dag, og hver ændring af fri-puljen giver en
// ny version pr. dag. Efter ca. 36 uger var der over 500 versioner, og
// loadActive kastede "Kostplanen kunne ikke bekræftes." for atleten.
const dayBefore = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') - n * 86400000).toISOString().slice(0, 10)

function manyWeeks({ plans = 80, versionsPerPlan = 7 } = {}) {
  const f = historyFixture()
  for (let p = 0; p < plans; p++) {
    const planId = uuid(1 + p), from = dayBefore(date, p)
    f.plan(1 + p, from)
    for (let v = 1; v <= versionsPerPlan; v++) {
      const n = 10000 + p * 100 + v
      f.version(n, planId, from, v, p === 0 && v === versionsPerPlan ? 2345 : 100 + v)
      if (v === versionsPerPlan) f.approve(n, planId, `${from}T10:00:00.${String(100000 + p).slice(-6)}Z`)
    }
  }
  return f
}

test('3404: aktiv plan findes stadig med over 500 versioner i historikken', async () => {
  const f = manyWeeks()
  assert.ok(f.data[tableNames[1]].length > 500)
  const plan = await createPlanAdapter({ enabled: true, client: f.client, athleteId, date }).loadActive()
  assert.equal(plan?.id, uuid(1))
  assert.equal(plan.revision, uuid(10000 + 7))
  const reads = f.calls.filter(c => c.table !== tableNames[0] && c.limit !== 0)
  assert.ok(reads.every(c => c.limit === 501))
})

test('3404: lille historik læses stadig med én læsning pr. tabel', async () => {
  const f = manyWeeks({ plans: 3, versionsPerPlan: 2 })
  const plan = await createPlanAdapter({ enabled: true, client: f.client, athleteId, date }).loadActive()
  assert.equal(plan?.id, uuid(1))
  assert.equal(f.calls.filter(c => c.table === tableNames[1] && c.limit === 501).length, 1)
  assert.equal(f.calls.filter(c => c.table === tableNames[2] && c.limit === 501).length, 1)
})
