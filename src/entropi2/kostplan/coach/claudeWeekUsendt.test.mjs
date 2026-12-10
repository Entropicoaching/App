// Ordre 3417: manuelle dage er ingen Claude-uge, og en usendt uge, der er gået, siger noget til coachen.
// Kun syntetiske rækker. Ingen database.
import test from 'node:test'
import assert from 'node:assert/strict'
import { renderToStaticMarkup } from 'react-dom/server'
import { plusDage, readClaudeWeek, weekModel } from './claudeWeekModel.mjs'
import { claudeWeekView } from './ClaudeWeek.mjs'

const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const athlete = { id: uuid(1), kcal_target: 2800, protein_target: 180 }
const today = '2026-12-08'
const meals = [{ name: 'Morgenmad', portions: [{ foodId: 'havregryn', grams: 90 }] }]
const uge = (start, { rationale = 'Syntetisk uge', basis = start, sent = false, offset = 0 } = {}) => {
  const plans = Array.from({ length: 7 }, (_, i) => ({ id: uuid(100 + offset + i), athlete_id: athlete.id,
    valid_from: plusDage(start, i), status: sent ? 'godkendt' : 'forslag' }))
  const versions = plans.map((p, i) => ({ id: uuid(200 + offset + i), plan_id: p.id, version_no: 1, effective_from: p.valid_from,
    basis_as_of: typeof basis === 'function' ? basis(p.valid_from) : basis, rationale, goal: 'vedligehold', intensity: 0.5, meals }))
  const approvals = sent ? versions.map(v => ({ version_id: v.id, plan_id: v.plan_id, athlete_id: athlete.id,
    approved_at: `${plusDage(start, -1)}T09:00:00Z`, approval_kind: 'coach' })) : []
  return { plans, versions, approvals }
}
const samlet = (...uger) => ({ plans: uger.flatMap(u => u.plans), versions: uger.flatMap(u => u.versions),
  approvals: uger.flatMap(u => u.approvals) })
// Klient, der kun svarer med planer fra og med gte-datoen, som databasen gør.
const klient = data => ({ from: table => {
  let fra = null
  const q = { select: () => q, eq: () => q, in: () => q, order: () => q,
    gte: (_, value) => { fra = value; return q },
    limit: () => table === 'kostplan_v1_seen' ? { data: [] }
      : { data: (data[table] ?? []).filter(r => table !== 'kostplan_v1_plans' || !fra || r.valid_from >= fra) } }
  return q } })
const tabeller = d => ({ kostplan_v1_plans: d.plans, kostplan_v1_versions: d.versions, kostplan_v1_approvals: d.approvals })

test('kandidat 2: syv manuelt aktiverede dage i træk er ingen uge fra Claude', () => {
  // planAdapter.activate: fast begrundelse, grundlagsdato = dagens egen dato, straks godkendt.
  const manuel = uge(plusDage(today, -3), { rationale: 'Coachen har gennemgået og aktiveret den lokale dagsplan.',
    basis: date => date, sent: true })
  assert.equal(weekModel({ ...manuel, athlete, today }).state, 'empty')
})

test('kandidat 3: en usendt uge, der er gået, giver coachen en linje', async () => {
  const gaaet = uge(plusDage(today, -9))
  const week = await readClaudeWeek({ client: klient(tabeller(gaaet)), athlete, today })
  assert.equal(week.state, 'empty')
  assert.deepEqual(week.missed, { start: plusDage(today, -9), end: plusDage(today, -3) })
  assert.match(renderToStaticMarkup(claudeWeekView(week)), /Ugen 29\. nov\. til 5\. dec\. blev ikke sendt\./)
})

test('kandidat 3: linjen står også over en ny uge, og ingen linje når ugen blev sendt', async () => {
  const data = samlet(uge(plusDage(today, -9)), uge(today, { offset: 50 }))
  const week = await readClaudeWeek({ client: klient(tabeller(data)), athlete, today })
  assert.equal(week.state, 'ready'); assert.equal(week.start, today)
  assert.match(renderToStaticMarkup(claudeWeekView(week)), /blev ikke sendt\./)
  const sendt = await readClaudeWeek({ client: klient(tabeller(uge(plusDage(today, -9), { sent: true }))), athlete, today })
  assert.equal(sendt.missed, null)
  assert.equal(renderToStaticMarkup(claudeWeekView(sendt)).includes('ikke sendt'), false)
})

test('kandidat 3: en senere sendt udgave af de samme dage giver ingen linje', () => {
  const start = plusDage(today, -9)
  const data = samlet(uge(start), uge(start, { basis: plusDage(start, -1), rationale: 'Ny udgave', sent: true, offset: 50 }))
  assert.equal(weekModel({ ...data, athlete, today }).missed, null)
})
