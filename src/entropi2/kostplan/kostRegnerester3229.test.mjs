import test from 'node:test'
import assert from 'node:assert/strict'
import { vaegtMaalLinje, vaegtRaekker } from './atlet/vaegtMaalModel.mjs'
import { vaegtklasseLinje } from '../kostMaal/model.mjs'
import { generateMeals } from './coach/model.mjs'
import { friStatus, friPost } from './friPulje.mjs'

// Ordre 3229: fire små regnefejl (FUND 19). Syntetiske tal.
const athleteId = 'synthetic-regnerest', date = '2026-11-16'
const dag = n => new Date(Date.parse(date + 'T00:00:00Z') - n * 864e5).toISOString().slice(0, 10)

test('a: vægtmålets procent bruger ugens snit som nævner, ikke seneste enkeltvejning', () => {
  const logs = Array.from({ length: 14 }, (_, i) => ({ athlete_id: athleteId, logged_at: dag(13 - i), weight: 80 - 0.1 * i }))
  const rows = vaegtRaekker(logs, athleteId)
  const linje = vaegtMaalLinje({ rows, date, version: { goal: 'cut', intensity: 0.1 } })
  const ugensSnit = rows.filter(r => r.date >= dag(6)).reduce((n, r) => n + r.kg, 0) / 7
  assert.ok(Math.abs(linje.observedPct - linje.weeklyKg / ugensSnit * 100) < 1e-9)
})

test('b: 83,04 kg mod klasse 83 kg er ikke "på klassegrænsen"', () => {
  assert.doesNotMatch(vaegtklasseLinje(83, { weight: 83.04 }), /på klassegrænsen/)
  assert.match(vaegtklasseLinje(83, { weight: 83.04 }), /over/)
  assert.match(vaegtklasseLinje(83, { weight: 83 }), /på klassegrænsen/)
  assert.match(vaegtklasseLinje(83, { weight: 82.5 }), /0,5 kg under/)
})

test('c: skalering holder realismegrænsen på 3 g for olie efter afrunding', () => {
  const catalog = [
    { id: 'olie', name: 'Olivenolie', per100g: { kcal: 884, protein: 0, carb: 0, fat: 100 } },
    { id: 'ris', name: 'Ris, kogt', per100g: { kcal: 130, protein: 2.7, carb: 28, fat: 0.3 } },
  ]
  const template = [{ id: 'm', name: 'Middag', items: [{ foodId: 'olie', grams: 5 }, { foodId: 'ris', grams: 300 }] }]
  const meals = generateMeals(template, catalog, 170)
  assert.ok(meals[0].items[0].grams >= 3, `olie ${meals[0].items[0].grams} g`)
})

test('d: under 1 kcal er ingen fri pulje og ingen "Fri: 0 kcal"-post', () => {
  assert.equal(friStatus({ friKcal: 0.4, logs: [], planNavne: [] }).pulje, 0)
  assert.equal(friStatus({ friKcal: 1, logs: [], planNavne: [] }).pulje, 1)
  assert.equal(friPost(undefined, 0.4), null)
  assert.equal(friPost(undefined, 1).kcal, 1)
})
