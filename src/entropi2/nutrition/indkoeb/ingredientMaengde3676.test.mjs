import test from 'node:test'
import assert from 'node:assert/strict'
import { readIngredients, quantityNumber } from './ingredients.mjs'
import { createMealTemplates } from '../skabeloner/model.mjs'
const raekke = quantity => ({ name: 'Ris', quantity, unit: 'g' })

test('3676: mængde .5, ,5, 1, og 1,5 godtages', () => {
  assert.equal(quantityNumber('.5'), .5)
  assert.equal(quantityNumber(',5'), .5)
  assert.equal(quantityNumber('1,5'), 1.5)
  assert.equal(quantityNumber('1,'), 1)
  assert.equal(quantityNumber('1.'), 1)
  assert.deepEqual(readIngredients([raekke('.5'), raekke('1,5')]).map(i => i.quantity), [.5, 1.5])
})

test('3676: ugyldige mængder afvises stadig', () => {
  for (const v of ['', '.', ',', 'abc', '1,2,3', '-1', '1e3', 0, '0', '.0']) {
    assert.throws(() => readIngredients([raekke(v)]), TypeError, String(v))
  }
})

test('3676: afvist række nævner rækkens navn og nummer', () => {
  assert.throws(() => readIngredients([raekke(10), { name: 'Havregryn', quantity: 'abc', unit: 'g' }]),
    err => err instanceof TypeError && /Havregryn/.test(err.message) && /2/.test(err.message))
})

test('3676: skabeloneditoren viser rækkens navn i beskeden', () => {
  const data = new Map()
  const storage = { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) }
  const rows = ['a', 'b', 'c'].map(id => ({ id, athlete_id: 'synthetic:3676', date: '2026-12-01', meal: 'Synthetic bowl', kcal: 400, protein: 20, carb: 60, fat: 10 }))
  const model = createMealTemplates({ enabled: true, athleteId: 'synthetic:3676', date: '2026-12-01', rows, storage })
  const id = model.snapshot().suggestions[0].id
  assert.equal(model.accept(id), true)
  assert.equal(model.setIngredients(id, [raekke('.5'), { name: 'Linser', quantity: 'x', unit: 'g' }]), false)
  assert.match(model.snapshot().error, /Linser/)
  assert.equal(model.setIngredients(id, [raekke('.5')]), true)
})
