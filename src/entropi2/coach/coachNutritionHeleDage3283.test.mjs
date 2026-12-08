import test from 'node:test'
import assert from 'node:assert/strict'
import { coachHomeModel } from './coachModel.mjs'
import { dayReceipt } from '../../mealEvidence.mjs'

// 3283: coachens snit og "Kcal ramt X af Y" tæller kun bekræftede hele dage, som kostjusteringen.
const today = '2026-11-02'
const dates = ['2026-10-27', '2026-10-28', '2026-10-29', '2026-10-30', '2026-11-02']
const meal = (id, date, kcal) => ({ id, athlete_id: 'athlete-1', date, meal: 'Syntetisk måltid', kcal, protein: 100 })
const full = date => {
  const rows = [meal('m-' + date, date, 2400)]
  return [...rows, { id: 'r-' + date, athlete_id: 'athlete-1', ...dayReceipt(rows, date, today) }]
}
const props = rows => ({ session: { user: { id: 'owner-1' } },
  readContext: { coachId: 'owner-1', day: today, athleteIds: ['athlete-1'] },
  athletes: [{ id: 'athlete-1' }], loading: false, loadError: false,
  coachNutrition: { coachId: 'owner-1', day: today, athleteIds: ['athlete-1'], from: '2026-10-27', through: today,
    state: 'ready', complete: true, rows, targets: [{ athlete_id: 'athlete-1', kcal_target: 2400, protein_target: 100 }] } })
const line = p => coachHomeModel(p, today).nutrition.get('athlete-1')

test('en dag med kun morgenmad uden bekræftelse trækker ikke snit og ramt', () => {
  const rows = [...dates.slice(0, 4).flatMap(full), meal('morgen', '2026-10-31', 400)]
  const value = line(props(rows))
  assert.equal(value.days, 4); assert.equal(value.kcal, 2400)
  assert.match(value.text, /Kcal ramt 4 af 4 dage/)
})
test('i dag tæller ikke, før den er bekræftet, og under 4 hele dage er stille', () => {
  assert.equal(line(props([...dates.slice(0, 3).flatMap(full), meal('i-dag', today, 2400)])), undefined)
})
