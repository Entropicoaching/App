import test from 'node:test'
import assert from 'node:assert/strict'
import { databaseTemplates, mergeTemplates, createMealTemplates } from './model.mjs'
import { nutritionContracts } from '../contracts.mjs'
import { createNutritionController } from '../controller.mjs'

// 3361: kun syntetiske skabeloner og id'er.
const athleteId = 'synthetic-a', date = '2026-12-08'
const oats = { meal: 'Syntetisk grød', kcal: 400, protein: 20, carb: 60, fat: 9 }
const shake = { meal: 'Syntetisk shake', kcal: 200, protein: 30, carb: 10, fat: 3 }
const dbRow = (id, name, items, extra = {}) => ({ id, athlete_id: athleteId, name, items, created_at: '2026-12-01', ...extra })
const keyOf = meal => JSON.stringify([meal.meal, meal.kcal, meal.protein, meal.carb, meal.fat])
function storage(templates) {
  const data = new Map(), writes = []
  if (templates) data.set('entropi2:nutrition:skabeloner:v1:' + athleteId, JSON.stringify({ version: 1, templates }))
  return { writes, getItem: k => data.get(k) ?? null, setItem: (k, v) => { writes.push(k); data.set(k, v) } }
}

const settle = () => new Promise(resolve => setTimeout(resolve, 0))

test('tom tabel og fejl giver kun de lokale skabeloner', () => {
  assert.deepEqual(databaseTemplates([], athleteId), [])
  assert.deepEqual(databaseTemplates(null, athleteId), [])
  const local = [{ id: keyOf(oats), name: 'Morgen', meal: oats }]
  const model = createMealTemplates({ enabled: true, athleteId, date, storage: storage(local), remote: null })
  assert.deepEqual(model.snapshot().templates.map(t => t.name), ['Morgen'])
})

test('databaseskabeloner flettes uden dubletter: samme navn og samme måltid er én', () => {
  const local = [{ id: keyOf(oats), name: 'Morgen', meal: oats }]
  const remote = [
    dbRow('t1', 'Morgen', [oats]),
    dbRow('t2', 'Morgen', [oats]),
    dbRow('t3', 'Grød igen', [oats]),
    dbRow('t4', 'Efter træning', [oats, shake]),
    dbRow('t5', 'Fremmed', [shake], { athlete_id: 'synthetic-b' }),
    dbRow('t6', 'Ugyldig', [{ meal: '', kcal: 1, protein: 1, carb: 1, fat: 1 }]),
  ]
  const model = createMealTemplates({ enabled: true, athleteId, date, storage: storage(local), remote })
  const names = model.snapshot().templates.map(t => [t.name, t.source ?? 'lokal'])
  assert.deepEqual(names, [['Morgen', 'lokal'], ['Grød igen', 'database'], ['Efter træning', 'database']])
  const combined = model.snapshot().templates[2]
  assert.deepEqual(combined.meal, { meal: 'Efter træning', kcal: 600, protein: 50, carb: 70, fat: 12 })
  assert.deepEqual(model.useTemplate('db:t4'), combined.meal)
})

test('databaseskabeloner er kun læsning: ingen omdøbning, sletning eller lagring', () => {
  const store = storage()
  const model = createMealTemplates({ enabled: true, athleteId, date, storage: store, remote: [dbRow('t1', 'Morgen', [oats])] })
  assert.equal(model.rename('db:t1', 'Nyt'), false)
  assert.equal(model.remove('db:t1'), false)
  assert.equal(model.setIngredients('db:t1', []), false)
  assert.deepEqual(store.writes, [])
})

test('mergeTemplates bevarer lokale først', () => {
  const local = [{ id: keyOf(shake), name: 'Shake', meal: shake }]
  const merged = mergeTemplates(local, databaseTemplates([dbRow('t1', 'Shake', [shake]), dbRow('t2', 'Morgen', [oats])], athleteId))
  assert.deepEqual(merged.map(t => t.id), [keyOf(shake), 'db:t2'])
})

test('kontrakten læser meal_templates som den ældre kostvisning og skriver intet', async () => {
  const calls = []
  const client = { from(table) {
    const call = { table, steps: [] }; calls.push(call)
    const chain = {
      select(v) { call.steps.push(['select', v]); return chain },
      eq(c, v) { call.steps.push(['eq', c, v]); return chain },
      order(c, o) { call.steps.push(['order', c, o]); return chain },
      insert() { throw new Error('ingen skrivning') },
      then(resolve) { return Promise.resolve({ data: [dbRow('t1', 'Morgen', [oats]), dbRow('t9', 'Fremmed', [oats], { athlete_id: 'synthetic-b' })], error: null }).then(resolve) },
    }
    return chain
  } }
  const rows = await nutritionContracts({ client }).loadMealTemplates(athleteId)
  assert.deepEqual(calls[0].steps, [['select', '*'], ['eq', 'athlete_id', athleteId], ['order', 'created_at', { ascending: false }]])
  assert.deepEqual(rows.map(r => r.id), ['t1'])
})

test('controlleren viser og logger en databaseskabelon efter indlæsning', async () => {
  const saved = []
  const contracts = { load: async () => [], loadMealTemplates: async () => [dbRow('t1', 'Morgen', [oats])],
    saveWithIdentity: async row => { saved.push(row); return { ok: true, id: 'row-1' } } }
  const c = createNutritionController({ enabled: true, athlete: { id: athleteId }, date, contracts, storage: storage(), currentDay: () => date })
  await c.load(); await settle()
  assert.deepEqual(c.snapshot().mealTemplates.templates.map(t => t.id), ['db:t1'])
  assert.deepEqual(c.weekPlanInputs().templates.map(t => t.id), ['db:t1'])
  assert.equal(await c.logTemplate('db:t1', 'intent-1'), true)
  assert.equal(saved[0].meal, 'Morgen') // 3674: skabelonens navn
})
