import test from 'node:test'
import assert from 'node:assert/strict'
import { unitsForFood } from '../../athleteShared.js'

// 3673: syntetiske data. En egen fødevare med navn som et Object-prototypefelt
// må ikke slå op i PORTION_UNITS' prototype og kaste i atletens Kost.
const gram = [{ label: 'g', grams: 1 }]

test('3673: fødevarenavn constructor og toString giver kun gram', () => {
  assert.deepEqual(unitsForFood({ name: 'constructor' }), gram)
  assert.deepEqual(unitsForFood({ name: 'toString' }), gram)
  assert.deepEqual(unitsForFood({ name: '__proto__' }), gram)
  assert.deepEqual(unitsForFood({ name: 'hasOwnProperty' }), gram)
})

test('3673: egen fødevare med navn constructor beholder sin egen enhed', () => {
  const food = { name: 'constructor', isCustom: true, unit_label: 'stk', unit_grams: 60 }
  assert.deepEqual(unitsForFood(food), [...gram, { label: 'stk', grams: 60 }])
})

test('3673: indbyggede fødevarer har uændrede enheder', () => {
  assert.deepEqual(unitsForFood({ name: 'Æg helt' }), [...gram, { label: 'stk', grams: 60 }])
  assert.deepEqual(unitsForFood({ name: 'Havregryn' }), [...gram, { label: 'dl', grams: 35 }])
})
