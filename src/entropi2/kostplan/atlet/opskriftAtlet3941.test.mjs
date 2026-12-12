// 3941: atleten ser opskriften (trin, minutter, planens gram) i kostugen; uden opskrift_id er visningen uændret.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readAthletePlan } from './dayModel.mjs'
import { opskriftIdFraBasis } from '../planAdapter.mjs'
import MealRecipe from './MealRecipe.mjs'
import { HUSSTAND_OPSKRIFTER } from '../husstand/opskrifter.mjs'

const athlete = 'atlet-3941', date = '2026-12-14'
const recipe = HUSSTAND_OPSKRIFTER[0]
const food = (id, name, grams) => ({ id, name, grams, kcal100: 100, protein100: 10, carb100: 10, fat100: 2 })
const plan = extra => ({ athlete_id: athlete, date, active: true, id: 'p1', revision: 'r1', meals: [
  { id: 'm1', name: 'Morgenmad', ...extra, foods: [food('f1', 'Havregryn', 93), food('f2', 'Skyr naturel', 215)] }] })
const render = meal => renderToStaticMarkup(h(MealRecipe, { meal }))

test('måltid med opskrift_id viser trin, minutter og planens gram', () => {
  const [meal] = readAthletePlan(plan({ opskrift_id: recipe.id }), athlete, date).meals
  assert.equal(meal.opskriftId, recipe.id)
  const html = render(meal)
  assert.match(html, /Se opskrift/)
  assert.ok(html.includes(`${recipe.minutter} minutter`))
  assert.ok(html.includes('Havregryn · 93 g'), 'planens gram, ikke grundportionens 80 g')
  assert.ok(!html.includes('Havregryn · 80 g'))
  for (const step of recipe.steps) assert.ok(html.includes(step.replace(/&/g, '&amp;').replace(/'/g, '&#x27;')) || html.includes(step.slice(0, 20)))
  assert.match(html, /1 portion/)
})

test('måltid uden opskrift_id eller med ukendt id er uændret', () => {
  const [plain] = readAthletePlan(plan({}), athlete, date).meals
  assert.deepEqual(Object.keys(plain), ['id', 'name', 'foods'])
  assert.equal(render(plain), '')
  const [unknown] = readAthletePlan(plan({ opskrift_id: 'findes-ikke' }), athlete, date).meals
  assert.equal(render(unknown), '')
  const [bad] = readAthletePlan(plan({ opskrift_id: '<x>' }), athlete, date).meals
  assert.equal(bad.opskriftId, undefined)
})

test('opskrift_id læses fra versionens calculation_basis, ikke fra måltidet', () => {
  const basis = { fri_pct: 10, opskrift_ids: [recipe.id, null, 'ugyldigt id!', 7] }
  assert.equal(opskriftIdFraBasis(basis, 0), recipe.id)
  for (const mi of [1, 2, 3, 4]) assert.equal(opskriftIdFraBasis(basis, mi), null)
  assert.equal(opskriftIdFraBasis({ fri_pct: 10 }, 0), null)
  assert.equal(opskriftIdFraBasis(null, 0), null)
})
