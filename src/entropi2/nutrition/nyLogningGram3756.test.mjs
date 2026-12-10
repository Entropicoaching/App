import test from 'node:test'
import assert from 'node:assert/strict'
import { logPortion } from './controller.mjs'
import { loggetIDag, nyMaengde } from '../kostplan/atlet/retMaengdeModel.mjs'

// 3756 (3621 Å2, 3734): ny logning af en fødevare gemmer gram i navnet; makroerne regnes på
// præcis det tal, så det viste og det regnede er det samme. Kun syntetiske data.
const food = { name: 'Syntetisk mad', kcal100: 1000, protein100: 100, carb100: 100, fat100: 100, isCustom: true, unit_label: 'stk', unit_grams: 40.4 }

test('ny logning i gram: 60,6 g står og regnes som 61 g', () => {
  const p = logPortion(food, '60,6', 0)
  assert.equal(p.meal, 'Syntetisk mad · 61 g')
  assert.equal(p.kcal, 610)
  assert.equal(p.protein, 61)
})

test('ny logning i stk: 1,5 stk a 40,4 g står som 61 g og regnes som 61 g', () => {
  const p = logPortion(food, '1,5', 1)
  assert.equal(p.meal, 'Syntetisk mad · 1.5 stk (61 g)')
  assert.equal(p.kcal, 610)
  assert.equal(p.fat, 61)
})

test('en mængde der rundes til 0 g logges ikke', () => {
  assert.equal(logPortion(food, '0,4', 0), null)
})

test('ny logning og Ret mængde til samme gram giver samme tal', () => {
  const p = logPortion(food, '1,5', 1)
  const row = { id: 'r1', ...p }
  const s = { loaded: true, logs: [row], editableIds: ['r1'], foods: [food] }
  const ny = nyMaengde(s, loggetIDag(s)[0], '61')
  assert.deepEqual([ny.kcal, ny.protein, ny.carb, ny.fat], [p.kcal, p.protein, p.carb, p.fat])
})
