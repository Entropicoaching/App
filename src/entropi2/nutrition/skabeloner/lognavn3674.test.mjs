import test from 'node:test'
import assert from 'node:assert/strict'
import { databaseTemplates, mergeTemplates, createMealTemplates } from './model.mjs'

// 3674: kun syntetiske skabeloner. Samme navneregel for ét og flere måltider.
const athleteId = 'synthetic-a', date = '2026-12-08'
const oats = { meal: 'Syntetisk grød', kcal: 400, protein: 20, carb: 60, fat: 9 }
const shake = { meal: 'Syntetisk shake', kcal: 200, protein: 30, carb: 10, fat: 3 }
const dbRow = (id, name, items) => ({ id, athlete_id: athleteId, name, items, created_at: '2026-12-01' })
const store = () => { const data = new Map(); return { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) } }

test('databaseskabelon med ét og med flere måltider logges under skabelonens navn', () => {
  const [one, many] = databaseTemplates([dbRow('t1', 'Morgen', [oats]), dbRow('t2', 'Efter træning', [oats, shake])], athleteId)
  assert.equal(one.meal.meal, 'Morgen')
  assert.equal(many.meal.meal, 'Efter træning')
  assert.deepEqual([one.meal.kcal, one.meal.protein], [400, 20])
  assert.equal(many.meal.kcal, 600)
})

test('useTemplate giver skabelonens navn, og dubletter vurderes stadig på måltidet', () => {
  const local = [{ id: JSON.stringify([oats.meal, 400, 20, 60, 9]), name: 'Morgen', meal: oats }]
  const remote = [dbRow('t1', 'Morgen', [oats]), dbRow('t2', 'Grød igen', [oats])]
  const model = createMealTemplates({ enabled: true, athleteId, date, storage: store(), remote })
  assert.deepEqual(model.snapshot().templates.map(t => t.name), ['Morgen', 'Grød igen'])
  assert.equal(model.useTemplate('db:t2').meal, 'Grød igen')
  assert.equal(mergeTemplates(local, databaseTemplates(remote, athleteId)).length, 2)
})
