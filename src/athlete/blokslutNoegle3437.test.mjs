// Ordre 3437: blokslutnøglen må aldrig blive "undefined:NaN" ved helt udaterede planer.
import test from 'node:test'
import assert from 'node:assert/strict'
import { install } from './prog3Loader.mjs'
install()
const { blokslutWeekKey } = await import('./programBlockOverview.mjs')

test('3437: udateret plan giver en stabil uge-nøgle uden undefined eller NaN', () => {
  const weeks = [{ id: '1' }, { id: '2', start_date: null }]
  const key = blokslutWeekKey(weeks, '2026-12-08')
  assert.doesNotMatch(key, /undefined|NaN/)
  assert.equal(blokslutWeekKey(weeks, '2026-12-09'), key)
  assert.notEqual(blokslutWeekKey(weeks, '2026-12-16'), key)
})

test('3437: kun fremtidige datoer giver også en gyldig nøgle', () => {
  assert.doesNotMatch(blokslutWeekKey([{ start_date: '2027-01-04' }], '2026-12-08'), /undefined|NaN/)
})

test('3437: daterede planer beholder start:ugeindeks', () => {
  assert.equal(blokslutWeekKey([{ start_date: '2026-11-30' }, { start_date: '2026-12-07' }], '2026-12-15'), '2026-12-07:1')
})
