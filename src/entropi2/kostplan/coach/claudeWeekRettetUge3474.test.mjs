// 3474: en uge, hvor seks dage er sendt og den syvende er rettet i hånden ("Ret denne dag"), er hos atleten.
// Den skal stadig vises som sendt uge, ikke som en uge med noget at sende. Ren model, syntetisk.
// 3654: 3417 viser ikke længere forbigåede uger som seneste sendte uge (de meldes som glemt), så today ligger
// på ugens sidste dag; prøvens pointe, at en rettet dag ikke gør ugen usendt, er den samme.
import test from 'node:test'
import assert from 'node:assert/strict'
import { plusDage, weekModel } from './claudeWeekModel.mjs'

const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const athlete = { id: uuid(1), kcal_target: 2800, protein_target: 180 }
const today = '2026-11-23'
const meals = [{ name: 'Morgenmad', portions: [{ foodId: 'havregryn', grams: 90 }] }]
const rows = { plans: [], versions: [], approvals: [] }
let n = 100
function plan(date, rationale, basis, createdAt, approvedAt) {
  const p = { id: uuid(n++), athlete_id: athlete.id, valid_from: date, status: approvedAt ? 'godkendt' : 'forslag' }
  const v = { id: uuid(n++), plan_id: p.id, version_no: 1, effective_from: date, basis_as_of: basis, rationale,
    goal: 'vedligehold', intensity: 0.5, meals, created_at: createdAt }
  rows.plans.push(p); rows.versions.push(v)
  if (approvedAt) rows.approvals.push({ version_id: v.id, plan_id: p.id, athlete_id: athlete.id, approved_at: approvedAt, approval_kind: 'coach' })
  return p
}
// Uge A (ældre) er sendt helt. Uge B (sidste uge) er sendt undtagen dag 3, som coachen rettede efter forslaget.
const a = '2026-11-10', b = '2026-11-17', rettet = plusDage(b, 3)
for (let i = 0; i < 7; i++) plan(plusDage(a, i), 'Uge A', '2026-11-09', '2026-11-09T08:00:00Z', '2026-11-09T09:00:00Z')
for (let i = 0; i < 7; i++) plan(plusDage(b, i), 'Uge B', '2026-11-16', '2026-11-16T08:00:00Z', i === 3 ? null : '2026-11-16T10:00:00Z')
plan(rettet, null, rettet, '2026-11-16T09:00:00Z', '2026-11-16T09:00:01Z')

test('3474: uge med en rettet dag er sendt', () => {
  const week = weekModel({ ...rows, athlete, today })
  assert.equal(week.start, b)
  assert.equal(week.status, 'sendt')
  assert.equal(week.days.find(d => d.date === rettet).manual, true)
})

test('3474: rettelse skrevet før forslaget gør ikke ugen sendt', () => {
  const tidlig = structuredClone(rows)
  tidlig.versions.at(-1).created_at = '2026-11-15T08:00:00Z'
  tidlig.approvals.at(-1).approved_at = '2026-11-15T08:00:01Z'
  const week = weekModel({ ...tidlig, athlete, today })
  assert.equal(week.start, b)
  assert.equal(week.status, 'udkast')
})
