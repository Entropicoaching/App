// Ordre 4285 (Marc 15. dec.: "forvirrende i sær når den samme ting opstår 2 gnge"): de samme vejninger giver
// samme tal og ord i coachens atletkort, Kost (atlet og coach), Hjem og Analyse. Opdigtede tal, intet fra rigtige atleter.
import test from 'node:test'
import assert from 'node:assert/strict'
import { weightSummary } from './startModel.mjs'
import { ugeVaegtLinje } from './ugeVaegt.mjs'
import { kostMaalModel } from '../kostMaal/model.mjs'
import { hjemUgeVaegt } from '../home/SenesteVaegte.mjs'
import { athleteCardModel } from '../coach/atletkort/athleteCardModel.mjs'
import { coachTrackingModel } from '../coach/coachTrackingModel.mjs'
import { coachHomeModel } from '../coach/coachModel.mjs'
import { productionFixture, day as today, athleteId as id } from '../coach/coachProductionFixture.mjs'
import { weightLine } from '../u3/athleteWeekModel.mjs'
import { buildNutritionReport } from '../kostplan/rapport/nutritionReport.mjs'

const dag = (n, from = today) => new Date(Date.parse(from + 'T00:00:00Z') - n * 86400000).toISOString().slice(0, 10)
const row = (logged_at, weight) => ({ athlete_id: id, logged_at, weight, created_at: logged_at + 'T07:00:00Z' })

function alle(vejninger, end = today) {
  const rows = vejninger.map(([n, kg]) => row(dag(n, end), kg))
  const cardWeight = { athleteId: id, day: end, state: 'ready', complete: true, from: dag(13, end), through: end,
    points: vejninger.map(([n, kg]) => ({ day: dag(n, end), kg })) }
  const p = productionFixture()
  const kort = athleteCardModel({ athlete: { id }, today: end, weight: cardWeight }).weight
  const kortKort = coachTrackingModel(p, coachHomeModel(p, end), { ...p.athletes[0], id }, null, cardWeight).weight
  const atlet = weightSummary(rows, id, end)
  const coachKost = kostMaalModel({ athlete: { id }, weightLogs: rows, today: end })
  return { kort, kortKort, atlet, coachKost, hjem: hjemUgeVaegt(rows, id, end),
    analyse: weightLine(rows, { id }, dag(-1, end)), rapport: buildNutritionReport({ enabled: true, athleteId: id, date: end, plans: [],
      weightLogs: rows, mealLogs: [] }).weight }
}

test('3 vejedage i hver uge: atletkort, Kost, Hjem, Analyse og rapport viser samme ændring med samme ord', () => {
  const t = alle([[0, 81], [2, 81.4], [5, 81.2], [7, 80.4], [9, 80.2], [12, 80.3]])
  const ord = '0,9 kg højere end ugen før'
  assert.equal(t.atlet.comparison, ord)
  assert.equal(t.coachKost.comparison, ord)
  assert.equal(t.hjem, `Snit 7 dage: 81,2 kg, ${ord}`)
  assert.equal(t.kort.text, `Vægttrend: ${ord}`)
  assert.equal(t.kortKort.text, t.kort.text)
  assert.equal(t.kort.deltaKg, 0.9); assert.equal(t.kortKort.deltaKg, 0.9)
  assert.equal(t.analyse.text, t.hjem)
  assert.equal(t.rapport.comparison, ord); assert.equal(t.rapport.average, t.atlet.average)
})

test('2 vejedage i hver uge: atletkortet viser også ændringen, som Kost og Hjem gør', () => {
  const t = alle([[0, 80], [3, 81], [8, 82], [11, 81.8]])
  const ord = '1,4 kg lavere end ugen før'
  assert.equal(t.coachKost.comparison, ord); assert.equal(t.atlet.comparison, ord)
  assert.equal(t.kort.state, 'ready'); assert.equal(t.kort.text, `Vægttrend: ${ord}`)
  assert.equal(t.kortKort.text, t.kort.text)
  assert.equal(t.analyse.text, t.hjem); assert.equal(t.hjem, ugeVaegtLinje(t.atlet))
  assert.equal(t.rapport.comparison, ord)
  assert.doesNotMatch(t.kort.text, /[+−-]\d|ugesnit/)
})

test('1 vejedag ugen før: ingen ændring nogen steder', () => {
  const t = alle([[0, 80], [2, 80.2], [9, 82]])
  assert.equal(t.atlet.comparison, null); assert.equal(t.coachKost.comparison, null)
  assert.equal(t.kort.state, 'insufficient'); assert.equal(t.kortKort, undefined)
  assert.equal(t.analyse, null); assert.equal(t.rapport.changeKg, null)
})
