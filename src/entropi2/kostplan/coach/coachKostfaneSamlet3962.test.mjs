// Ordre 3962: profilens Kost-fane samler maal, ugens plan og kostlog. Kun syntetiske raekker, ingen database.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { plusDage, readClaudeWeek } from './claudeWeekModel.mjs'
import { kostlogModel, kostlogView } from './KostlogModPlan.mjs'
import KostFaneUge, { kostFaneUgeView, readKostFaneLog, ingenUge } from './KostFaneUge.mjs'

const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const athlete = { id: uuid(1), kcal_target: 2800, protein_target: 180 }
const D = '2026-12-14'
const meals = [{ name: 'Morgenmad', kcal: 500, portions: [{ foodId: 'havregryn', grams: 90 }] }]
const plans = Array.from({ length: 7 }, (_, i) => ({ id: uuid(100 + i), athlete_id: athlete.id, valid_from: plusDage(D, i - 1), status: 'godkendt' }))
const versions = plans.map((p, i) => ({ id: uuid(300 + i), plan_id: p.id, version_no: 1, effective_from: p.valid_from,
  basis_as_of: plusDage(D, -2), rationale: 'Syntetisk uge', goal: 'vedligehold', intensity: 0.5, meals }))
const approvals = versions.map(v => ({ version_id: v.id, plan_id: v.plan_id, athlete_id: athlete.id, approved_at: '2026-12-13T09:00:00Z', approval_kind: 'coach' }))
const klient = (data, calls = []) => ({ from: table => {
  calls.push(table)
  const q = { select: () => q, eq: () => q, in: () => q, order: () => q, gte: () => q, lte: () => q,
    limit: () => table === 'kostplan_v1_seen' ? { data: null, error: { message: 'relation does not exist' } } : { data: data[table] ?? [] } }
  return q } })
const fuld = { kostplan_v1_plans: plans, kostplan_v1_versions: versions, kostplan_v1_approvals: approvals }

test('uden plan: kun linjen Ingen kostuge sendt endnu', async () => {
  const week = await readClaudeWeek({ client: klient({}), athlete, today: D })
  const html = renderToStaticMarkup(kostFaneUgeView(week))
  assert.match(html, /Ingen kostuge sendt endnu/)
  assert.equal(ingenUge, 'Ingen kostuge sendt endnu')
  assert.doesNotMatch(html, /Ugens kostplan|Send uge|<button/)
})

test('sendt uge: status vises, Set udebliver naar kostplan_v1_seen ikke findes, ingen knapper', async () => {
  const week = await readClaudeWeek({ client: klient(fuld), athlete, today: D })
  const html = renderToStaticMarkup(kostFaneUgeView(week))
  assert.match(html, /Ugens kostplan/)
  assert.match(html, /data-status="sendt"/)
  assert.match(html, /Sendt 13\. dec\./)
  assert.doesNotMatch(html, /data-seen|Læst af atleten|<button/)
})

test('Set vises, naar atleten har set ugen', async () => {
  const seen = versions.map(v => ({ version_id: v.id, athlete_id: athlete.id, seen_at: '2026-12-14T10:00:00Z' }))
  const kæde = rows => { const q = { select: () => q, eq: () => q, in: () => q, order: () => q, gte: () => q, lte: () => q, limit: () => ({ data: rows }) }; return q }
  const client = { from: table => kæde(table === 'kostplan_v1_seen' ? seen : fuld[table] ?? []) }
  const week = await readClaudeWeek({ client, athlete, today: D })
  assert.equal(week.seen, 'set')
  assert.match(renderToStaticMarkup(kostFaneUgeView(week)), /Læst af atleten 14\. dec\./)
})

test('kostloggen laeses kun for atleten og de seneste 7 dage; fejl giver ingen log', async () => {
  const kald = []
  const query = { select: c => (kald.push(['select', c]), query), eq: (k, v) => (kald.push(['eq', k, v]), query),
    gte: (k, v) => (kald.push(['gte', k, v]), query), lte: (k, v) => (kald.push(['lte', k, v]), query), order: () => query,
    limit: () => ({ data: [{ id: 'a', athlete_id: athlete.id, date: D, meal: 'Morgenmad', kcal: 510 }, { id: 'b', athlete_id: uuid(9), date: D, meal: 'Fremmed', kcal: 1 }] }) }
  const rows = await readKostFaneLog({ client: { from: t => (kald.push(['from', t]), query) }, athlete, today: D })
  assert.deepEqual(kald.filter(k => k[0] === 'from' || k[0] === 'eq' || k[0] === 'gte' || k[0] === 'lte'),
    [['from', 'meal_logs'], ['eq', 'athlete_id', athlete.id], ['gte', 'date', '2026-12-08'], ['lte', 'date', D]])
  assert.deepEqual(rows.map(r => r.id), ['a'])
  assert.equal(await readKostFaneLog({ client: { from: () => ({ select: () => ({ eq: () => ({ gte: () => ({ lte: () => ({ order: () => ({ limit: () => ({ error: { message: 'x' } }) }) }) }) }) }) }) }, athlete, today: D }), undefined)
})

test('planen og loggen giver Kostlog mod planen med de eksisterende komponenter', async () => {
  const days = [{ date: D, label: 'man. 14. dec.', meals: [{ name: 'Morgenmad', kcal: 500, recipeName: null }] }]
  const html = renderToStaticMarkup(kostlogView(kostlogModel({ days, today: D,
    mealLogs: [{ id: 'a', athlete_id: athlete.id, date: D, meal: 'Morgenmad', kcal: 510 }] })))
  assert.match(html, /Kostlog mod planen/)
  assert.match(html, /Morgenmad \(plan 500 kcal\): Som planlagt/)
})

test('komponenten viser indlaesning foerst og intet uden klient', () => {
  assert.match(renderToStaticMarkup(h(KostFaneUge, { client: klient({}), athlete, today: D })), /Henter ugen/)
  assert.equal(renderToStaticMarkup(h(KostFaneUge, { client: null, athlete, today: D })), '')
})

test('KostTab beholder maalene oeverst og monterer kostfanen derunder uden at kopiere komponenter', () => {
  const kilde = readFileSync(new URL('../../../dashboard/KostTab.jsx', import.meta.url), 'utf8')
  assert.ok(kilde.indexOf('Athlete setup') < kilde.indexOf('<KostFaneUge'))
  assert.match(kilde, /import KostFaneUge from '\.\.\/entropi2\/kostplan\/coach\/KostFaneUge\.mjs'/)
  assert.doesNotMatch(kilde, /kostlogModel|readClaudeWeek|meal_logs/)
})
