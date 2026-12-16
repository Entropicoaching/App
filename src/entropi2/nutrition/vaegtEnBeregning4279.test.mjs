// Ordre 4279: atlet (Kost i dag), coach (KostMaal) og Hjem viser samme ugesnit og samme ændring med samme ord.
// Opdigtede tal, intet fra rigtige atleter.
import test from 'node:test'
import assert from 'node:assert/strict'
import { weightSummary } from './startModel.mjs'
import { ugeVaegtLinje, VAEGT_MIN_DAGE } from './ugeVaegt.mjs'
import { kostMaalModel } from '../kostMaal/model.mjs'
import { hjemUgeVaegt } from '../home/SenesteVaegte.mjs'

const id = 'synthetic-4279', today = '2026-11-02'
const row = (logged_at, weight) => ({ athlete_id: id, logged_at, weight, created_at: logged_at + 'T07:00:00Z' })
const day = n => new Date(Date.parse(today + 'T00:00:00Z') - n * 86400000).toISOString().slice(0, 10)

function tre(rows) {
  const atlet = weightSummary(rows, id, today)
  const coach = kostMaalModel({ athlete: { id }, weightLogs: rows, today })
  return { atlet, coach, atletLinje: ugeVaegtLinje(atlet), hjem: hjemUgeVaegt(rows, id, today) }
}

test('reglen er 2 vejedage i hver uge', () => assert.equal(VAEGT_MIN_DAGE, 2))

test('2 vejedage i hver uge: alle tre viser samme snit og ændring', () => {
  const { atlet, coach, atletLinje, hjem } = tre([row(day(0), 80), row(day(3), 81), row(day(8), 82), row(day(11), 81.8)])
  assert.equal(atlet.comparison, '1,4 kg lavere end ugen før')
  assert.equal(coach.comparison, atlet.comparison)
  assert.equal(coach.average, atlet.average)
  assert.equal(atletLinje, 'Snit 7 dage: 80,5 kg, 1,4 kg lavere end ugen før')
  assert.equal(hjem, atletLinje)
})

test('3 vejedage i hver uge: samme tal og ord alle steder', () => {
  const { atlet, coach, atletLinje, hjem } = tre([row(day(0), 81), row(day(2), 81.4), row(day(5), 81.2),
    row(day(7), 80.4), row(day(9), 80.2), row(day(12), 80.3)])
  assert.equal(atletLinje, 'Snit 7 dage: 81,2 kg, 0,9 kg højere end ugen før')
  assert.equal(coach.comparison, atlet.comparison)
  assert.equal(hjem, atletLinje)
})

test('7 vejedage ugen før og én dag sprunget over i denne uge: snit over 6 dage, ens alle steder', () => {
  const rows = [0, 1, 2, 4, 5, 6].map(n => row(day(n), 81.5))
    .concat([7, 8, 9, 10, 11, 12, 13].map(n => row(day(n), 82.4)))
  const { atlet, coach, atletLinje, hjem } = tre(rows)
  assert.equal(atlet.days, 6); assert.equal(coach.days, 6)
  assert.equal(atletLinje, 'Snit 7 dage: 81,5 kg, 0,9 kg lavere end ugen før')
  assert.equal(coach.comparison, atlet.comparison)
  assert.equal(hjem, atletLinje)
})

test('1 vejedag i ugen før: ingen ændring nogen steder; 1 vejedag i ugen: ingen linje', () => {
  const en = tre([row(day(0), 80), row(day(2), 80.2), row(day(9), 82)])
  assert.equal(en.atlet.comparison, null); assert.equal(en.coach.comparison, null); assert.equal(en.coach.trend, null)
  assert.equal(en.hjem, 'Snit 7 dage: 80,1 kg'); assert.equal(en.hjem, en.atletLinje)
  assert.equal(tre([row(day(0), 80)]).hjem, '')
})

test('under 0,05 kg forskel: "samme som ugen før" hos atlet, coach og Hjem', () => {
  const { atlet, coach, hjem } = tre([row(day(0), 80), row(day(1), 80.02), row(day(7), 80), row(day(8), 80)])
  assert.equal(atlet.comparison, 'samme som ugen før'); assert.equal(coach.comparison, 'samme som ugen før')
  assert.match(hjem, /samme som ugen før$/)
})
