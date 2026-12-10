import test from 'node:test'
import assert from 'node:assert/strict'
import { addCalendarDays } from '../../calendarDate.js'
import { weekTargetLine, readWeekNutrition } from './coachData.mjs'
import { fakeBackend } from './fakeBackend.fixture.mjs'

// Ordre 3741 (3699 fund 6): ugelinjen forsvinder ikke tavst over 400 rækker, og dagen i dag
// tæller ikke som logget dag (samme regel som u3/nutritionWeek.mjs og kostDageModPlan.mjs). Syntetisk.
const A = 'atlet-syntetisk-3741'
const day = '2026-11-11' // onsdag; ugen starter mandag 9. nov.
const d = n => addCalendarDays(day, n)
const meal = (date, kcal, protein) => ({ date, meal: 'Syntetisk måltid', kcal, protein })
const goal = { kcal_target: 2800, protein_target: 180 }

test('3741: over 400 måltidsrækker giver en dansk linje, ikke tavst tab', async () => {
  const meals = Array.from({ length: 401 }, (_, i) => ({ athlete_id: A, ...meal(d(-(i % 9)), 100, 10) }))
  const f = fakeBackend({ tables: { athletes: [{ id: A, ...goal }], nutrition_targets_v1: [], meal_logs: meals } })
  const data = await readWeekNutrition({ client: f.client, athleteId: A, day })
  assert.ok(data, 'læsningen giver et svar, ikke null')
  const line = weekTargetLine({ ...data, day })
  assert.ok(line, 'linjen vises')
  assert.match(line.text, /^Kost: over 400 måltidsrækker/)
  // Uden mål på atleten vises stadig intet, som før.
  assert.equal(weekTargetLine({ ...data, goal: { kcal_target: null, protein_target: '' }, day }), null)
  // Under loftet er alt som før.
  const few = fakeBackend({ tables: { athletes: [{ id: A, ...goal }], nutrition_targets_v1: [], meal_logs: meals.slice(0, 400) } })
  assert.match(weekTargetLine({ ...(await readWeekNutrition({ client: few.client, athleteId: A, day })), day }).text, /^Kost (sidste|denne) uge: /)
})

test('3741: dagen i dag er ikke afsluttet og tæller ikke som logget dag', () => {
  // Mandag og tirsdag fuldt logget, i dag kun morgenmad.
  const meals = [meal(d(-2), 2800, 180), meal(d(-1), 2800, 180), meal(day, 500, 30)]
  assert.equal(weekTargetLine({ goal, meals, day }).text,
    'Kost denne uge: protein 180 g mod mål 180 g, 2.800 kcal mod 2.800 i snit pr. logget dag (2 af 7 dage)')
  // Kun i dag logget: intet snit endnu.
  assert.equal(weekTargetLine({ goal, meals: [meal(day, 500, 30)], day }), null)
})
