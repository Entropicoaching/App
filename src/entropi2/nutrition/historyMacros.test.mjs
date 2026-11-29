import test from 'node:test'
import assert from 'node:assert/strict'
import { historyMacros, macroAverages } from './historyDays.mjs'
import { createNutritionController } from './controller.mjs'
import { mountNutrition } from './view.mjs'
import { syntheticHost, find, flush } from './synthetic-dom.mjs'

const row = (values = {}) => ({ athlete_id: 'synthetic-macros', date: '2026-11-02',
  meal: 'Synthetic meal', kcal: 100, protein: 10, carb: 5, fat: 2, ...values })

test('historyMacros: sums carb and fat per day, receipts and bad dates ignored', () => {
  const sums = historyMacros([row(), row({ carb: '20,5', fat: '1,5' }), row({ date: '2026-11-01', carb: 0, fat: 0 }),
    row({ meal: '[appData2-day-v1][]', carb: null }), row({ date: 'bad' })])
  assert.deepEqual([...sums], [['2026-11-02', { carb: 25.5, fat: 3.5 }], ['2026-11-01', { carb: 0, fat: 0 }]])
  assert.equal(historyMacros(null).size, 0)
})

test('historyMacros: an unknown meal removes only its own day', () => {
  const sums = historyMacros([row(), row({ fat: null }), row({ date: '2026-11-01' })])
  assert.deepEqual([...sums.keys()], ['2026-11-01'])
  // Order must not matter: an unknown meal first, valid meals after, still no entry.
  assert.equal(historyMacros([row({ fat: null }), row()]).size, 0)
})

async function history(t, rows) {
  const controller = createNutritionController({ enabled: true, athlete: { id: 'synthetic-macros', kcal_target: 2000, protein_target: 150 }, date: '2026-11-03',
    storage: { getItem() { return null }, setItem() {} },
    contracts: { async load() { return rows }, async save() { return true } } })
  const host = syntheticHost(), cleanup = mountNutrition(host, controller, { clock: () => new Date('2026-11-05T12:00:00+01:00') })
  t.after(cleanup)
  await flush()
  await find(host, 'button', 'Se historik').fire('click')
  return find(host, 'h2', 'Historik · seneste 30 dage').parentElement
}

test('history view: day sum keeps the old line and adds one carb and fat line', async t => {
  const section = await history(t, [row(), row({ meal: 'Synthetic second', carb: '20,5', fat: 62 })])
  const day = section.querySelectorAll('section')[0]
  assert.ok(find(day, 'p', '200 kcal · 20 g protein'))
  assert.equal(day.querySelectorAll('p').filter(n => n.textContent === 'Kulhydrat 25,5 g · fedt 64 g').length, 1)
})

test('history view: no carb and fat line when the day needs checking', async t => {
  const section = await history(t, [row(), row({ fat: null })])
  assert.ok(find(section, 'p', 'Næringsdata skal kontrolleres'))
  assert.equal(section.textContent.includes('Kulhydrat '), false)
})

test('macroAverages: mean per logged day in the span, null for no days, gaps or bad dates', () => {
  const rows = [row({ date: '2026-11-02', carb: 10, fat: 4 }), row({ date: '2026-11-02', carb: 10, fat: 4 }), row({ date: '2026-11-03', carb: 5, fat: 2 }), row({ date: '2026-10-01', carb: 999, fat: 999 })]
  assert.deepEqual(macroAverages(rows, '2026-11-01', '2026-11-07'), { carb: 12.5, fat: 5 })
  assert.equal(macroAverages(rows, '2026-11-10', '2026-11-16'), null)
  assert.equal(macroAverages([...rows, row({ date: '2026-11-04', fat: null })], '2026-11-01', '2026-11-07'), null)
  assert.equal(macroAverages(rows, 'bad', '2026-11-07'), null)
  assert.equal(macroAverages(null, '2026-11-01', '2026-11-07'), null)
})
