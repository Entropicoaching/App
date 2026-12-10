import test from 'node:test'
import assert from 'node:assert/strict'
import { loggetIDag, nyMaengde } from './retMaengdeModel.mjs'
import { scaledMeal, mealValues } from './dayModel.mjs'

// 3734 (3705 F4 og F5): det gemte og det viste gram er det samme tal, som makroerne regnes på.
// Kun syntetiske data.
const tiendedele = foods => foods.reduce((sum, food) => sum + Math.round(food.grams * 10), 0)

test('F4: ret mængde 60,6 g gemmes som 61 g, og makroerne regnes på 61 g', () => {
  const row = { id: 'r1', meal: 'Syntetisk mad · 50 g', kcal: 500, protein: 50, carb: 50, fat: 50 }
  const s = { loaded: true, logs: [row], editableIds: ['r1'], foods: [{ name: 'Syntetisk mad', kcal100: 1000, protein100: 100, carb100: 100, fat100: 100 }] }
  const ny = nyMaengde(s, loggetIDag(s)[0], '60,6')
  assert.equal(ny.meal, 'Syntetisk mad · 61 g')
  assert.equal(ny.kcal, 610)
  assert.equal(ny.protein, 61)
  // Næste rettelse til samme 61 g flytter intet.
  const igen = { ...s, logs: [{ ...row, meal: ny.meal, kcal: ny.kcal, protein: ny.protein, carb: ny.carb, fat: ny.fat }] }
  const uaendret = nyMaengde(igen, loggetIDag(igen)[0], '61')
  assert.deepEqual(uaendret, ny)
})

test('F4: uden fødevaretal skaleres rækken også fra de viste hele gram', () => {
  const row = { id: 'r1', meal: 'Ukendt mad · 100 g', kcal: 1000, protein: 100, carb: 100, fat: 100 }
  const s = { loaded: true, logs: [row], editableIds: ['r1'], foods: [] }
  const ny = nyMaengde(s, loggetIDag(s)[0], '60.6')
  assert.deepEqual(ny, { meal: 'Ukendt mad · 61 g', kcal: 610, protein: 61, carb: 61, fat: 61 })
})

test('F4: en mængde der rundes til 0 g gemmes ikke', () => {
  const row = { id: 'r1', meal: 'Ukendt mad · 100 g', kcal: 100, protein: 10, carb: 10, fat: 1 }
  const s = { loaded: true, logs: [row], editableIds: ['r1'], foods: [] }
  assert.equal(nyMaengde(s, loggetIDag(s)[0], '0,4'), null)
})

test('F5: tre varer rettet til 100 g står som 100 g ved næste visning', () => {
  const foods = [
    { id: 'a', name: 'Syntetisk A', grams: 50, kcal100: 100, protein100: 10, carb100: 10, fat100: 1 },
    { id: 'b', name: 'Syntetisk B', grams: 50, kcal100: 200, protein100: 5, carb100: 20, fat100: 2 },
    { id: 'c', name: 'Syntetisk C', grams: 50, kcal100: 300, protein100: 1, carb100: 30, fat100: 3 },
  ]
  const next = scaledMeal(foods, 100)
  assert.equal(next.grams, 100)
  assert.equal(tiendedele(next.foods), 1000)
  assert.ok(next.foods.every(food => Math.abs(food.grams - 100 / 3) < 0.1))
  assert.deepEqual(next.values, mealValues(next.foods))
})

test('F5: summen af varerne er den gemte total for mange mængder', () => {
  const foods = [
    { id: 'a', name: 'Syntetisk A', grams: 37, kcal100: 100, protein100: 10, carb100: 10, fat100: 1 },
    { id: 'b', name: 'Syntetisk B', grams: 41, kcal100: 200, protein100: 5, carb100: 20, fat100: 2 },
    { id: 'c', name: 'Syntetisk C', grams: 13, kcal100: 300, protein100: 1, carb100: 30, fat100: 3 },
    { id: 'd', name: 'Syntetisk D', grams: 9, kcal100: 50, protein100: 1, carb100: 5, fat100: 0 },
  ]
  for (const total of [1, 7, 55.5, 99.9, 100, 123.4, 250, 333.3, 1000]) {
    const next = scaledMeal(foods, total)
    assert.equal(tiendedele(next.foods), Math.round(total * 10), String(total))
    assert.equal(next.grams * 10, tiendedele(next.foods), String(total))
  }
  // Totalen gemmes med 0,1 g: 100,04 g er 100 g.
  assert.equal(scaledMeal(foods, 100.04).grams, 100)
})
