import test from 'node:test'
import assert from 'node:assert/strict'
import { withOwnFoods } from './foodSearch.mjs'
import { foodPortion, unitsForFood } from './controller.mjs'

// 3487: en delt fødevare (fra coach eller anden atlet) beholder ejerens enhed.
// Kun syntetiske fødevarer og id'er.
const athleteId = 'synthetic-a'
const sharedBar = { id: 'cf-3487-1', athlete_id: 'synthetic-coach', is_shared: true, name: 'Syntetisk delt bar 3487',
  kcal100: 400, protein100: 30, carb100: 40, fat100: 12, unit_label: 'bar', unit_grams: 50 }
const sharedBanana = { id: 'cf-3487-2', athlete_id: 'synthetic-coach', is_shared: true, name: 'Banan',
  kcal100: 90, protein100: 1, carb100: 20, fat100: 0, unit_label: 'stk', unit_grams: 150 }

test('delt fødevare kan logges i ejerens enhed', () => {
  const [food] = withOwnFoods([], [sharedBar], athleteId)
  assert.equal(food.isShared, true)
  assert.deepEqual(unitsForFood(food), [{ label: 'g', grams: 1 }, { label: 'bar', grams: 50 }])
  const value = foodPortion(food, '2', 1)
  assert.equal(value.meal, 'Syntetisk delt bar 3487 · 2 bar (100 g)')
  assert.equal(value.kcal, 400)
})

test('delt fødevare med katalognavn bruger sin egen gramvægt, ikke katalogets', () => {
  const [food] = withOwnFoods([], [sharedBanana], athleteId)
  assert.deepEqual(unitsForFood(food), [{ label: 'g', grams: 1 }, { label: 'stk', grams: 150 }])
  assert.equal(foodPortion(food, '1', 1).meal, 'Banan · 1 stk (150 g)')
})

test('katalogvare og delt fødevare uden enhed er uændrede', () => {
  assert.deepEqual(unitsForFood({ name: 'Banan' }), [{ label: 'g', grams: 1 }, { label: 'stk', grams: 120 }])
  const [plain] = withOwnFoods([], [{ ...sharedBar, unit_label: null, unit_grams: null }], athleteId)
  assert.deepEqual(unitsForFood(plain), [{ label: 'g', grams: 1 }])
})
