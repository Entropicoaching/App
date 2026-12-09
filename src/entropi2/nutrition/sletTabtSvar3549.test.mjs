import test from 'node:test'
import assert from 'node:assert/strict'
import { createNutritionController } from './controller.mjs'
import { nutritionContracts } from './contracts.mjs'

// 3549: en sletning lander i databasen, men svaret tabes. Næste forsøg rammer 0 rækker.
// Kun syntetiske data; klienten er en lille falsk meal_logs-tabel.
const day = '2026-11-03', athlete = 'synthetic-athlete'
const meal = (id, kcal) => ({ id, athlete_id: athlete, date: day, meal: 'Synthetic ' + id, kcal, protein: 10, carb: 10, fat: 5, created_at: day + 'T0' + kcal / 100 + ':00:00Z' })

function fakeDb(rows, opts = {}) {
  const table = rows.map(r => ({ ...r }))
  let lost = opts.loseDeleteReply || 0
  const client = {
    from() {
      return {
        delete() {
          const where = {}
          const chain = {
            eq(key, value) { where[key] = value; return chain },
            async select() {
              const hit = table.filter(r => Object.entries(where).every(([k, v]) => r[k] === v))
              for (const r of hit) table.splice(table.indexOf(r), 1)
              if (lost > 0) { lost--; throw new TypeError('Failed to fetch') }
              return { data: hit.map(r => ({ id: r.id })), error: null }
            },
          }
          return chain
        },
        select() {
          const chain = { eq: () => chain, gte: () => chain, lte: () => chain,
            async order() { return opts.failLoad ? { data: null, error: new Error('synthetic read') } : { data: table.map(r => ({ ...r })), error: null } } }
          return chain
        },
      }
    },
  }
  return { client, table, opts }
}

function controllerFor(db) {
  return createNutritionController({ enabled: true, athlete: { id: athlete, kcal_target: 2000, protein_target: 100 },
    date: day, contracts: nutritionContracts({ client: db.client }) })
}

test('3549: tabt svar på en sletning, der landede, viser rækken som fjernet uden fejl', async () => {
  const db = fakeDb([meal('meal-a', 300), meal('meal-b', 500)], { loseDeleteReply: 1 })
  const c = controllerFor(db); await c.load()
  assert.equal(await c.remove('meal-a', 'first', true), true)
  const s = c.snapshot()
  assert.equal(s.phase, 'saved'); assert.equal(s.message, 'Måltid fjernet.')
  assert.deepEqual(s.logs.map(r => r.id), ['meal-b'])
  assert.equal(s.totals.kcal, 500)
  assert.deepEqual(db.table.map(r => r.id), ['meal-b'])
  c.dispose()
})

test('3549: tabt svar og fejlet genlæsning beholder fejlen, og prøv igen med 0 ramte rækker fjerner rækken', async () => {
  const db = fakeDb([meal('meal-a', 300), meal('meal-b', 500)], { loseDeleteReply: 1 })
  const c = controllerFor(db); await c.load()
  db.opts.failLoad = true
  assert.equal(await c.remove('meal-a', 'first', true), false)
  assert.equal(c.snapshot().message, 'Måltidet blev ikke fjernet. Prøv igen.')
  assert.deepEqual(c.snapshot().logs.map(r => r.id).sort(), ['meal-a', 'meal-b'])
  db.opts.failLoad = false
  assert.equal(await c.remove('meal-a', 'retry', true), true)
  assert.equal(c.snapshot().message, 'Måltid fjernet.')
  assert.deepEqual(c.snapshot().logs.map(r => r.id), ['meal-b'])
  c.dispose()
})

test('3549: 0 ramte rækker, mens rækken stadig findes, er stadig en fejl', async () => {
  const db = fakeDb([meal('meal-a', 300)])
  const c = createNutritionController({ enabled: true, athlete: { id: athlete, kcal_target: 2000, protein_target: 100 }, date: day,
    contracts: { ...nutritionContracts({ client: db.client }), remove: async () => false } })
  await c.load()
  assert.equal(await c.remove('meal-a', 'x', true), false)
  assert.equal(c.snapshot().phase, 'save-error')
  assert.deepEqual(c.snapshot().logs.map(r => r.id), ['meal-a'])
  c.dispose()
})

test('3549: fortryd med tabt svar siger ikke "stadig gemt", når rækken er væk', async () => {
  const db = fakeDb([meal('meal-a', 300)], { loseDeleteReply: 1 })
  const c = controllerFor(db); await c.load()
  assert.equal(await c.undoRows(['meal-a'], 'undo'), 1)
  assert.equal(c.snapshot().message, 'Måltid fortrudt.')
  assert.deepEqual(c.snapshot().logs, [])
  c.dispose()
})
