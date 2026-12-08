import test from 'node:test'
import assert from 'node:assert/strict'
import { enkelKostModel } from './EnkelKost.mjs'

const plan = { names: ['Morgenmad', 'Frokost', 'Aftensmad'], protein: 150 }

test('3289: X af Y, protein og næste åbne planmåltid', () => {
  const m = enkelKostModel(plan, { status: 'ready', todayNames: ['Morgenmad', 'Snack'], todayProtein: 40 })
  assert.deepEqual(m, { klaret: 1, antal: 3, protein: 40, proteinMaal: 150, kcal: 0, kcalMaal: null, naeste: 'Frokost' })
})

test('3289: alt logget giver ingen næste; ingen plan eller læsefejl giver null', () => {
  assert.equal(enkelKostModel(plan, { status: 'ready', todayNames: ['Morgenmad', 'Frokost', 'Aftensmad'], todayProtein: 150 }).naeste, null)
  assert.equal(enkelKostModel(null, { status: 'ready', todayNames: [] }), null)
  assert.equal(enkelKostModel(plan, { status: 'error' }), null)
})
