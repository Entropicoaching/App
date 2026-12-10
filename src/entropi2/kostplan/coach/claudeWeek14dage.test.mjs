// Ordre 3434: et forslag fra Claude på flere uger vises med de rigtige uger, også når
// læsevinduet (valid_from fra i dag minus 13) skærer forslagets første dage væk.
// Kun syntetiske rækker. Ingen database.
import test from 'node:test'
import assert from 'node:assert/strict'
import { plusDage, readClaudeWeek } from './claudeWeekModel.mjs'

const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const athlete = { id: uuid(1), kcal_target: 2800, protein_target: 180 }
const meals = [{ name: 'Morgenmad', portions: [{ foodId: 'havregryn', grams: 90 }] }]
// Mandag i uge 1 af forslaget.
const D = '2026-11-30'
// Ét forslag (samme begrundelse og grundlagsdato) på `dage` dage; de første `sendt` dage er sendt.
const forslag = (dage, sendt = 0) => {
  const plans = Array.from({ length: dage }, (_, i) => ({ id: uuid(100 + i), athlete_id: athlete.id,
    valid_from: plusDage(D, i), status: i < sendt ? 'godkendt' : 'forslag' }))
  const versions = plans.map((p, i) => ({ id: uuid(300 + i), plan_id: p.id, version_no: 1, effective_from: p.valid_from,
    basis_as_of: plusDage(D, -2), rationale: 'Syntetisk forslag på flere uger', goal: 'vedligehold', intensity: 0.5, meals }))
  const approvals = versions.slice(0, sendt).map(v => ({ version_id: v.id, plan_id: v.plan_id, athlete_id: athlete.id,
    approved_at: `${plusDage(D, -1)}T09:00:00Z`, approval_kind: 'coach' }))
  return { kostplan_v1_plans: plans, kostplan_v1_versions: versions, kostplan_v1_approvals: approvals }
}
// Klient, der kun svarer med planer fra og med gte-datoen, som databasen gør.
const klient = data => ({ from: table => {
  let fra = null
  const q = { select: () => q, eq: () => q, in: () => q, order: () => q,
    gte: (_, value) => { fra = value; return q },
    limit: () => table === 'kostplan_v1_seen' ? { data: [] }
      : { data: (data[table] ?? []).filter(r => table !== 'kostplan_v1_plans' || !fra || r.valid_from >= fra) } }
  return q } })

test('14 dage: tirsdag i uge 2 viser uge 2 mandag til søndag', async () => {
  const today = plusDage(D, 8)
  const week = await readClaudeWeek({ client: klient(forslag(14, 7)), athlete, today })
  assert.equal(week.state, 'ready')
  assert.equal(week.start, plusDage(D, 7)); assert.equal(week.end, plusDage(D, 13))
  assert.deepEqual(week.days.map(d => d.label.split(' ')[0]), ['man.', 'tirs.', 'ons.', 'tors.', 'fre.', 'lør.', 'søn.'])
  // Uge 2 er ikke sendt, og ingen dag mangler.
  assert.equal(week.days.every(d => d.planId && d.state !== 'sendt' && d.state !== 'mangler'), true)
  assert.equal(week.status, 'udkast')
  assert.equal(week.missed, null)
})

test('14 dage: hver dag i uge 2 viser samme uge', async () => {
  for (let i = 7; i <= 13; i++) {
    const week = await readClaudeWeek({ client: klient(forslag(14)), athlete, today: plusDage(D, i) })
    assert.equal(week.start, plusDage(D, 7), `i dag = ${plusDage(D, i)}`)
  }
})

test('14 dage: dagen efter forslaget siges uge 2 som ikke sendt, ikke en forskudt uge', async () => {
  const week = await readClaudeWeek({ client: klient(forslag(14, 7)), athlete, today: plusDage(D, 14) })
  assert.equal(week.state, 'empty')
  assert.deepEqual(week.missed, { start: plusDage(D, 7), end: plusDage(D, 13) })
})

test('28 dage: tirsdag i uge 4 viser uge 4, selv om de første dage er uden for vinduet', async () => {
  const week = await readClaudeWeek({ client: klient(forslag(28, 21)), athlete, today: plusDage(D, 22) })
  assert.equal(week.start, plusDage(D, 21)); assert.equal(week.end, plusDage(D, 27))
})
