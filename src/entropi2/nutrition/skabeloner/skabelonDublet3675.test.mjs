import test from 'node:test'
import assert from 'node:assert/strict'
import { databaseTemplates, mergeTemplates, createMealTemplates } from './model.mjs'

// 3675: kun syntetiske data. Samme måltid under to navne er ét måltid i liste og snapshot.
const athleteId = 'synthetic-a', date = '2026-12-08'
const oats = { meal: 'Syntetisk grød', kcal: 400, protein: 20, carb: 60, fat: 9 }
const keyOf = meal => JSON.stringify([meal.meal, meal.kcal, meal.protein, meal.carb, meal.fat])
const dbRow = (id, name, items) => ({ id, athlete_id: athleteId, name, items, created_at: '2026-12-01' })
function storage(templates) {
  const data = new Map()
  if (templates) data.set('entropi2:nutrition:skabeloner:v1:' + athleteId, JSON.stringify({ version: 1, templates }))
  return { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) }
}

test('to databaseskabeloner med samme måltid og forskellige navne er én række', () => {
  const rows = databaseTemplates([dbRow('t1', 'Morgen', [oats]), dbRow('t2', 'Grød igen', [oats])], athleteId)
  assert.deepEqual(rows.map(t => t.id), ['db:t1'])
})

test('lokal skabelon skjuler databaseskabelon med samme måltid under andet navn', () => {
  const local = [{ id: keyOf(oats), name: 'Morgen', meal: oats }]
  const merged = mergeTemplates(local, databaseTemplates([dbRow('t1', 'Grød igen', [oats])], athleteId))
  assert.deepEqual(merged.map(t => t.id), [keyOf(oats)])
})

test('snapshot: liste og forslag bruger samme nøgle, måltidet vises kun ét sted', () => {
  const local = [{ id: keyOf(oats), name: 'Morgen', meal: oats }]
  const model = createMealTemplates({ enabled: true, athleteId, date, storage: storage(local),
    remote: [dbRow('t1', 'Grød igen', [oats]), dbRow('t2', 'Tredje navn', [oats])] })
  const snap = model.snapshot()
  assert.equal(snap.templates.filter(t => keyOf(t.meal) === keyOf(oats)).length, 1)
  assert.equal(snap.suggestions.filter(t => t.id === keyOf(oats)).length, 0)
})
