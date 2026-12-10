// Ordre 3784: coachen har sendt hele ugen fra Claude og skifter onsdag planen i hånden ("Ret denne dag").
// Atleten ser den nyeste godkendelse; coachens kostuge skal vise den samme dag, ikke den gamle. Ren model, syntetisk.
import test from 'node:test'
import assert from 'node:assert/strict'
import { weekModel, plusDage } from './claudeWeekModel.mjs'
import { storedSnapshot, uuid } from '../dailyReference.fixture.mjs'

const athlete = { id: 'synthetic-3784-athlete', kcal_target: 100, protein_target: 10 }
const start = '2026-12-07'
const onsdag = plusDage(start, 2)

function rows({ manualAt = '2026-12-09T09:00:00Z' } = {}) {
  const plans = [], versions = [], approvals = []
  const add = (n, date, rationale, at, kcal) => {
    plans.push({ id: uuid(n), athlete_id: athlete.id, valid_from: date, status: 'godkendt' })
    versions.push({ id: uuid(n + 500), plan_id: uuid(n), version_no: 1, effective_from: date, rationale,
      basis_as_of: rationale ? start : null, created_at: at, ...storedSnapshot(kcal, 10) })
    approvals.push({ version_id: uuid(n + 500), plan_id: uuid(n), athlete_id: athlete.id, approved_at: at })
  }
  for (let i = 0; i < 7; i++) add(1 + i, plusDage(start, i), 'Syntetisk uge 3784.', '2026-12-06T18:00:00Z', 100)
  add(50, onsdag, null, manualAt, 90)
  return { plans, versions, approvals }
}

test('3784: håndaktiveret dag efter en sendt uge vises hos coachen som atleten ser den', () => {
  const week = weekModel({ ...rows(), athlete, today: onsdag })
  assert.equal(week.status, 'sendt')
  const dagen = week.days.find(d => d.date === onsdag)
  assert.equal(dagen.planId, uuid(50))
  assert.equal(dagen.manual, true)
  assert.equal(dagen.kcal, 90)
  assert.equal(week.days.find(d => d.date === plusDage(start, 1)).planId, uuid(2))
})

test('3784: en håndaktiveret dag fra før ugen blev sendt slår ikke den sendte uge', () => {
  const week = weekModel({ ...rows({ manualAt: '2026-12-05T09:00:00Z' }), athlete, today: onsdag })
  const dagen = week.days.find(d => d.date === onsdag)
  assert.equal(dagen.planId, uuid(3))
  assert.equal(dagen.manual, false)
})
