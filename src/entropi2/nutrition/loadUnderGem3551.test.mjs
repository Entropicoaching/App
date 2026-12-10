// 3551: en load() afvist under et gem køres én gang, når gemmet er slut. Syntetiske data, falske løfter.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createNutritionController } from './controller.mjs'

const meal = { meal: 'Syntetisk måltid', kcal: 500, protein: 30, carb: 50, fat: 10 }
const tick = () => new Promise(resolve => setTimeout(resolve, 0))

test('3551: load under gem afvises nu, men forsøges igen én gang bagefter', async () => {
  let loads = 0, releaseSave
  const c = createNutritionController({ enabled: true, athlete: { id: 'syn-a' }, date: '2026-11-02',
    contracts: {
      async load() { loads++; return loads > 1 ? [{ id: 'r1', athlete_id: 'syn-a', date: '2026-11-02', ...meal }] : [] },
      save() { return new Promise(resolve => { releaseSave = () => resolve(true) }) },
    } })
  await c.load()
  assert.equal(loads, 1)
  const saving = c.log(meal, 'i1')
  await tick()
  assert.equal(await c.load(), false)
  assert.equal(await c.load(), false)
  assert.equal(loads, 1)
  releaseSave(); await saving
  for (let i = 0; i < 10; i++) await tick()
  assert.equal(loads, 2)
  assert.equal(c.snapshot().logs.length, 1)
})

test('3551: ingen ekstra load, når intet blev afvist', async () => {
  let loads = 0
  const c = createNutritionController({ enabled: true, athlete: { id: 'syn-a' }, date: '2026-11-02',
    contracts: { async load() { loads++; return [] }, async save() { return true } } })
  await c.load(); await c.log(meal, 'i2')
  for (let i = 0; i < 5; i++) await tick()
  assert.equal(loads, 1)
})
