import test from 'node:test'
import assert from 'node:assert/strict'
import { readIngredients } from './ingredients.mjs'
import { buildShoppingList } from './shoppingList.mjs'
const maaltid = (id, ingredients) => ({ id, meal: 'Synthetic ' + id, ingredients })

test('3712: "200 g." og "100 g" giver én linje med summen', () => {
  const list = buildShoppingList([maaltid('a', [{ name: 'Ris', quantity: 200, unit: 'g.' }]), maaltid('b', [{ name: 'Ris', quantity: 100, unit: 'g' }])], ['a', 'b'])
  assert.equal(list.items.length, 1)
  assert.equal(list.items[0].quantity, 300)
  assert.equal(list.items[0].unit, 'g')
})

test('3712: "Kogt" og "kogt" giver én linje, første skrivemåde af navnet bevares', () => {
  const list = buildShoppingList([
    maaltid('a', [{ name: 'Ris', quantity: 200, unit: 'g', preparation: 'Kogt' }]),
    maaltid('b', [{ name: 'ris', quantity: 100, unit: 'g', preparation: 'kogt' }])], ['a', 'b'])
  assert.equal(list.items.length, 1)
  assert.equal(list.items[0].quantity, 300)
  assert.equal(list.items[0].name, 'Ris')
})

test('3712: kogt og raa holdes stadig adskilt', () => {
  const list = buildShoppingList([maaltid('a', [{ name: 'Ris', quantity: 1, unit: 'g', preparation: 'kogt' }, { name: 'Ris', quantity: 1, unit: 'g', preparation: 'raa' }])], ['a'])
  assert.equal(list.items.length, 2)
})

test('3712: tomt navn giver ikke dobbelt raekkehenvisning', () => {
  assert.throws(() => readIngredients([{ name: 'Ris', quantity: 1, unit: 'g' }, { name: '', quantity: 1, unit: 'g' }]),
    err => err instanceof TypeError && /^Ingrediens i række 2 kræver/.test(err.message) && (err.message.match(/række/g) || []).length === 1)
})
