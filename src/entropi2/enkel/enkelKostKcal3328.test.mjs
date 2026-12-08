import test from 'node:test'
import assert from 'node:assert/strict'
import { enkelKostModel } from './EnkelKost.mjs'
import { mealsModel } from '../home/today/todayModel.mjs'

const dag = '2026-12-08'
const raekke = (meal, kcal, protein) => ({ athlete_id: 'a1', date: dag, meal, kcal, protein })
const plan = { names: ['Morgenmad', 'Frokost'], protein: 150, kcal: 2400 }

test('3328: med plan viser kcal summeret som dagens rækker', () => {
  const meals = mealsModel([raekke('Morgenmad', 500.4, 30), raekke('Snack', 250, 10)], 'a1', dag)
  assert.equal(meals.todayKcal, 750)
  const m = enkelKostModel(plan, meals)
  assert.equal(m.kcal, 750)
  assert.equal(m.kcalMaal, 2400)
})

test('3328: uden plan-kcal er kcalMaal null (ingen kcal-tekst)', () => {
  const m = enkelKostModel({ names: ['Morgenmad'], protein: 150, kcal: null }, mealsModel([raekke('Morgenmad', 500, 30)], 'a1', dag))
  assert.equal(m.kcalMaal, null)
})

test('3328: ingen måltider giver 0 kcal af planen', () => {
  const m = enkelKostModel(plan, mealsModel([], 'a1', dag))
  assert.equal(m.kcal, 0)
  assert.equal(m.kcalMaal, 2400)
})
