import test from 'node:test'
import assert from 'node:assert/strict'
import { loggetIDag, nyMaengde } from './retMaengdeModel.mjs'

// 3219 (F3185 fund 7): en rettet mængde regnes fra fødevarens tal pr. 100 g, når de findes,
// og en manglende makro bliver ukendt, ikke 0. Kun syntetiske data.
const snap = (row, foods = []) => ({ loaded: true, logs: [row], editableIds: [row.id], foods })
const item = s => loggetIDag(s)[0]

test('fødevare med kcal pr. 100 g men uden fedt: 3 g rettet til 100 g giver 120 kcal, ikke 133', () => {
  const row = { id: 'r1', meal: 'Syntetisk mad · 3 g', kcal: 4, protein: 0, carb: 1, fat: 0 }
  const s = snap(row, [{ name: 'Syntetisk mad', kcal100: 120, protein100: 10, carb100: 15, fat100: null }])
  const ny = nyMaengde(s, item(s), '100')
  assert.equal(ny.kcal, 120)
  assert.equal(ny.protein, 10)
  assert.equal(ny.carb, 15)
  assert.equal(ny.fat, 0, 'fedt findes kun i rækken og skaleres derfra')
  assert.equal(ny.meal, 'Syntetisk mad · 100 g')
  assert.equal(ny.ukendt, undefined)
})

test('fødevaren findes, også med andet mellemrum og store bogstaver i navnet', () => {
  const row = { id: 'r1', meal: 'Syntetisk mad · 3 g', kcal: 4, protein: 0, carb: 1, fat: 0 }
  const s = snap(row, [{ name: ' syntetisk  Mad', kcal100: 120, protein100: 10, carb100: 15, fat100: 2 }])
  assert.deepEqual(nyMaengde(s, item(s), '100'), { meal: 'Syntetisk mad · 100 g', kcal: 120, protein: 10, carb: 15, fat: 2 })
})

test('uden fødevaren: en manglende makro i rækken bliver ukendt, ikke 0', () => {
  const row = { id: 'r1', meal: 'Ukendt mad · 50 g', kcal: 100, protein: null, carb: 10, fat: '' }
  const s = snap(row)
  const ny = nyMaengde(s, item(s), '100')
  assert.equal(ny.kcal, 200)
  assert.equal(ny.carb, 20)
  assert.equal(ny.protein, null)
  assert.equal(ny.fat, null)
  assert.deepEqual(ny.ukendt, ['protein', 'fat'])
})

test('fødevare og række mangler begge en makro: ukendt; hele fødevaren giver præcise tal', () => {
  const row = { id: 'r1', meal: 'Syntetisk mad · 3 g', kcal: 4, protein: 0, carb: 1, fat: null }
  const delvis = snap(row, [{ name: 'Syntetisk mad', kcal100: 120, protein100: 10, carb100: 15 }])
  assert.deepEqual(nyMaengde(delvis, item(delvis), '100').ukendt, ['fat'])
  const hel = snap({ ...row, fat: 0 }, [{ name: 'Syntetisk mad', kcal100: 120, protein100: 10, carb100: 15, fat100: 2 }])
  assert.deepEqual(nyMaengde(hel, item(hel), '100'), { meal: 'Syntetisk mad · 100 g', kcal: 120, protein: 10, carb: 15, fat: 2 })
})

test('uden fødevaren og med alle tal i rækken: skaleret fra rækken som før', () => {
  const row = { id: 'r1', meal: 'Ukendt mad · 50 g', kcal: 100, protein: 5, carb: 10, fat: 2 }
  const s = snap(row)
  assert.deepEqual(nyMaengde(s, item(s), '75'), { meal: 'Ukendt mad · 75 g', kcal: 150, protein: 8, carb: 15, fat: 3 })
  assert.equal(nyMaengde(s, item(s), '0'), null)
  assert.equal(nyMaengde(s, item(s), 'tekst'), null)
})
