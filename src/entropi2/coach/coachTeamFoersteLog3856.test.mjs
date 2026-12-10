// Ordre 3856 (Marc 10. dec., dom 3666 fund 2): en ny klient uden plan starter ved første log i coachens teamoversigt,
// så "x/N dage" vises som for klienter med plan (før: "1/28 dage" uden plan, men "1/4" med plan).
import test from 'node:test'
import assert from 'node:assert/strict'
import { coachTeamModel } from './coachTeamModel.mjs'
import { coachHomeModel } from './coachModel.mjs'
import { productionFixture, day, athleteId } from './coachProductionFixture.mjs'
import { addCalendarDays } from '../../calendarDate.js'

const model = p => coachTeamModel({ enabled: true, props: p, context: coachHomeModel(p, p.today) })
const log = (id, date) => ({ id, athlete_id: athleteId, logged_at: `${date}T10:00:00Z`, weight: 50, reps_completed: 5,
  rpe_actual: 7, exercises: { sessions: { id: 'synthetic-session' } } })

test('uden plan: første log sætter start, ens med en klient med plan', () => {
  const p = productionFixture()
  p.calendarWeeks = { [athleteId]: [] }
  p.coachActionsStatus.activity.rows = [log('s1', addCalendarDays(day, -3)), log('s2', day)]
  const uden = model(p).athletes[0]
  assert.equal(uden.trainingFrom, addCalendarDays(day, -3)); assert.equal(uden.trainingWindow, 4); assert.equal(uden.trainingDays, 2)
  p.calendarWeeks = { [athleteId]: [{ id: 'w1', athlete_id: athleteId, week_number: 1, start_date: addCalendarDays(day, -3) }] }
  const med = model(p).athletes[0]
  assert.equal(med.trainingFrom, uden.trainingFrom); assert.equal(med.trainingWindow, uden.trainingWindow)
})

test('uden plan og første log for over 28 dage siden: standardvinduet', () => {
  const p = productionFixture()
  p.calendarWeeks = { [athleteId]: [] }
  p.coachActionsStatus.activity.rows = [log('s1', addCalendarDays(day, -40)), log('s2', day)]
  const a = model(p).athletes[0]
  assert.equal(a.trainingWindow, undefined); assert.equal(a.trainingDays, 1)
})

test('planerne ikke læst: ingen start fra logs', () => {
  const p = productionFixture()
  p.coachActionsStatus.calendar = 'loading'
  p.coachActionsStatus.activity.rows = [log('s1', addCalendarDays(day, -3)), log('s2', day)]
  assert.equal(model(p)?.athletes[0]?.trainingWindow, undefined)
})
