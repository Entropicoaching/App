import test from 'node:test'
import assert from 'node:assert/strict'
import { buildShoppingList } from './shoppingList.mjs'
const shopping = ingredients => buildShoppingList([{ id: 'a', ingredients }], ['a']).items
const rows = items => items.map(i => [i.quantity, i.unit])

test('enheder: g, gram, gr, kg og kilo slås sammen til gram', () => {
  const items = shopping([{ name: 'Ris', quantity: 200, unit: 'gram' }, { name: 'Ris', quantity: 0.3, unit: 'kilo' },
    { name: 'Ris', quantity: 50, unit: 'gr' }, { name: 'Ris', quantity: 25, unit: 'g' }, { name: 'Ris', quantity: 1, unit: 'kg' }])
  assert.deepEqual(rows(items), [[1575, 'g']])
})

test('enheder: ml, cl, dl og l slås sammen til ml', () => {
  const items = shopping([{ name: 'Fond', quantity: 1, unit: 'l' }, { name: 'Fond', quantity: 5, unit: 'dl' },
    { name: 'Fond', quantity: 2, unit: 'cl' }, { name: 'Fond', quantity: 10, unit: 'ml' }])
  assert.deepEqual(rows(items), [[1530, 'ml']])
})

test('enheder: rumfang uden kendt massefylde bliver ikke til gram', () => {
  const items = shopping([{ name: 'Fond', quantity: 100, unit: 'g' }, { name: 'Fond', quantity: 2, unit: 'dl' }])
  assert.deepEqual(rows(items), [[100, 'g'], [200, 'ml']])
})

test('enheder: vand, mælk og olie har kendt massefylde og lægges sammen med gram', () => {
  assert.deepEqual(rows(shopping([{ name: 'Mælk', quantity: 1, unit: 'l' }, { name: 'Mælk', quantity: 5, unit: 'dl' },
    { name: 'Mælk', quantity: 100, unit: 'g' }])), [[1600, 'g']])
  assert.deepEqual(rows(shopping([{ name: 'Vand', quantity: 2, unit: 'dl' }, { name: 'Vand', quantity: 50, unit: 'gram' }])), [[250, 'g']])
  const olie = shopping([{ name: 'Olivenolie', quantity: 1, unit: 'dl' }, { name: 'Olivenolie', quantity: 8, unit: 'g' }])
  assert.equal(olie.length, 1)
  assert.ok(Math.abs(olie[0].quantity - 100) < 1e-9 && olie[0].unit === 'g')
})

test('enheder: ukendte enheder og andre fødevarer med id står uændret adskilt', () => {
  const items = shopping([{ name: 'Æg', quantity: 6, unit: 'stk' }, { name: 'Æg', quantity: 4, unit: 'stk' },
    { name: 'Sauce', quantity: 1, unit: 'dl' }, { name: 'Sauce', quantity: 1, unit: 'dl' }])
  assert.deepEqual(rows(items), [[10, 'stk'], [200, 'ml']])
})
