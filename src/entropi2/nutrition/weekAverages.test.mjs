import test from 'node:test'
import assert from 'node:assert/strict'
import { createNutritionController } from './controller.mjs'
import { mountNutrition } from './view.mjs'
import { syntheticHost, find, flush } from './synthetic-dom.mjs'

const row = (date, kcal, protein) => ({ athlete_id: 'synthetic-avg', date, meal: 'Synthetic meal', kcal, protein, carb: 5, fat: 2 })
async function lines(t, rows, goals = {}) {
  const controller = createNutritionController({ enabled: true, athlete: { id: 'synthetic-avg', ...goals }, date: '2026-11-25',
    storage: { getItem() { return null }, setItem() {} },
    contracts: { async load() { return rows }, async save() { return true }, async update() { return true }, async remove() { return true } }, })
  const host = syntheticHost(), cleanup = mountNutrition(host, controller)
  t.after(cleanup); await flush()
  const list = find(host, 'h2', 'Din uge').parentElement.querySelectorAll('li').map(li => li.textContent)
  return { list, week: find(host, 'h2', 'Din uge').parentElement }
}
const four = [row('2026-11-02', 2000, 100), row('2026-11-03', 3000, 200),
  row('2026-11-17', 2500, 160), row('2026-11-24', 2600, 170)]

test('week averages: one line per calendar week, oldest first, weeks without log are left out, no goals shows no reached', async t => {
  const { list } = await lines(t, four)
  assert.deepEqual(list, ['Uge 45: snit 2.500 kcal · 150 g protein · 5 g kulhydrat · 2 g fedt',
    'Uge 47: 1 dag logget · 2.500 kcal · 160 g protein · 5 g kulhydrat · 2 g fedt', 'Uge 48: 1 dag logget · 2.600 kcal · 170 g protein · 5 g kulhydrat · 2 g fedt'])
})

test('week averages: with goals each line adds days reached', async t => {
  const { list } = await lines(t, four, { kcal_target: 2500, protein_target: 165 })
  assert.equal(list[0], 'Uge 45: snit 2.500 kcal · 150 g protein · 5 g kulhydrat · 2 g fedt · kcal-mål nået 0 dage · proteinmål nået 1 dag')
  assert.equal(list.length, 3)
  assert.equal(list[1], 'Uge 47: 1 dag logget · 2.500 kcal · 160 g protein · 5 g kulhydrat · 2 g fedt · kcal-mål nået 1 dag · proteinmål nået 0 dage')
  const one = await lines(t, four, { protein_target: 165 })
  assert.equal(one.list[2], 'Uge 48: 1 dag logget · 2.600 kcal · 170 g protein · 5 g kulhydrat · 2 g fedt · mål nået 1 dag')
})

test('week averages: existing trend line stays and paragraph count is unchanged', async t => {
  const { week } = await lines(t, four)
  assert.ok(find(week, 'p', 'Loggede dage pr. kalenderuge: 2 → 1 → 1 · ældste først, denne uge indtil nu.'))
})

test('week averages: carb and fat mean per logged day; a week with an unknown meal keeps its old line', async t => {
  const full = (date, carb, fat) => ({ ...row(date, 2000, 100), carb, fat })
  const { list } = await lines(t, [full('2026-11-23', 100, 40), full('2026-11-24', 200, 50), { ...full('2026-11-02', 100, 40), fat: null }, row('2026-11-03', 2000, 100)])
  assert.equal(list[1], 'Uge 48: snit 2.000 kcal · 100 g protein · 150 g kulhydrat · 45 g fedt')
  assert.equal(list[0], 'Uge 45: snit kan ikke vises')
})

test('3194: 0 uger med log giver én kort linje og ingen trendlinje', async t => {
  const { list, week } = await lines(t, [row('2026-10-01', 2000, 100)])
  assert.deepEqual(list, ['Ingen log de seneste fire uger.'])
  assert.equal(week.querySelectorAll('p').filter(p => /Loggede dage pr\. kalenderuge/.test(p.textContent)).length, 0)
})

test('3194: 1 uge med log viser kun den uge og ingen trendlinje', async t => {
  const { list, week } = await lines(t, [row('2026-11-24', 2600, 170)])
  assert.equal(list.length, 1)
  assert.match(list[0], /^Uge 48: 1 dag logget/)
  assert.equal(week.querySelectorAll('p').filter(p => /Loggede dage pr\. kalenderuge/.test(p.textContent)).length, 0)
})

test('3194: 3 uger med log viser tre linjer og trendlinjen uden nuller', async t => {
  const { list, week } = await lines(t, [row('2026-11-03', 2000, 100), row('2026-11-17', 2500, 160), row('2026-11-24', 2600, 170)])
  assert.equal(list.length, 3)
  assert.ok(!list.some(l => /ingen log/.test(l)))
  assert.ok(find(week, 'p', 'Loggede dage pr. kalenderuge: 1 → 1 → 1 · ældste først, denne uge indtil nu.'))
})
