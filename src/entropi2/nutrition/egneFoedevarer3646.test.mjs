import test from 'node:test'
import assert from 'node:assert/strict'
import { createMealTemplates } from './skabeloner/model.mjs'
import { withOwnFoods } from './foodSearch.mjs'
import { unitsForFood } from '../../athleteShared.js'

// 3646: syntetiske data. To kopier af kosten (to faner eller en gammel og en
// ny controller) deler samme lager. En ændring i den ene må ikke slette en
// skabelon, som den anden har gemt imens.
const athleteId = 'synthetic-a', date = '2026-11-03'
const meal = (name, kcal) => ({ meal: name, kcal, protein: 20, carb: 60, fat: 9 })
const row = (id, m, day = date) => ({ ...m, id, athlete_id: athleteId, date: day })
const havre = meal('Havre og mælk', 400), skyr = meal('Skyr med bær', 250)
const rows = [row('a', havre), row('b', havre, '2026-10-30'), row('c', havre, '2026-10-21'), row('d', skyr)]
function sharedStorage() {
  const data = new Map()
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => { data.set(key, value) } }
}
const stored = storage => JSON.parse(storage.getItem('entropi2:nutrition:skabeloner:v1:' + athleteId)).templates

test('3646: omdøbning i en ældre kopi sletter ikke en skabelon gemt i en anden', () => {
  const storage = sharedStorage()
  const first = createMealTemplates({ enabled: true, athleteId, date, rows, storage })
  const havreId = first.snapshot().suggestions[0].id
  assert.equal(first.accept(havreId), true)
  const second = createMealTemplates({ enabled: true, athleteId, date, rows, storage })
  assert.equal(second.saveFromDiary('d'), 'stored')
  assert.equal(first.rename(havreId, 'Morgenmad'), true)
  assert.deepEqual(stored(storage).map(item => item.name).sort(), ['Morgenmad', 'Skyr med bær'])
})

test('3646: sletning og ingredienser i en ældre kopi bevarer den andens skabelon', () => {
  const storage = sharedStorage()
  const first = createMealTemplates({ enabled: true, athleteId, date, rows, storage })
  const havreId = first.snapshot().suggestions[0].id
  assert.equal(first.accept(havreId), true)
  const second = createMealTemplates({ enabled: true, athleteId, date, rows, storage })
  assert.equal(second.saveFromDiary('d'), 'stored')
  assert.equal(first.setIngredients(havreId, [{ name: 'Havregryn', quantity: '80', unit: 'g' }]), true)
  assert.equal(stored(storage).length, 2)
  assert.equal(first.remove(havreId), true)
  assert.deepEqual(stored(storage).map(item => item.name), ['Skyr med bær'])
})

test('3646: en delt egen fødevare beholder sin enhed', () => {
  const rowsDb = [{ id: 'cf-1', athlete_id: 'synthetic-coach', name: 'Syntetisk bar', unit_label: 'stk', unit_grams: 60,
    kcal100: 400, protein100: 30, carb100: 40, fat100: 12 }]
  const [food] = withOwnFoods([], rowsDb, athleteId)
  assert.equal(food.isShared, true)
  assert.deepEqual(unitsForFood(food), [{ label: 'g', grams: 1 }, { label: 'stk', grams: 60 }])
})

test('3646: katalogvarer uden markering får ikke en fremmed enhed', () => {
  assert.deepEqual(unitsForFood({ name: 'Syntetisk katalogvare', unit_label: 'stk', unit_grams: 60 }), [{ label: 'g', grams: 1 }])
})
