import test from 'node:test'
import assert from 'node:assert/strict'
import { weekSessions } from './weekSessions.mjs'

// Ordre 3710: coachen flytter ugens start_date efter logning (programHandlinger.js setBlockStartDate
// og applyWeekDateFill). Sættene hentes på ugens exercise_id (laesninger.js fetchExerciseLogs), så de
// hører til ugen uanset dato og må ikke falde ud af ugelinje, ugeplan og pasoverblik.
const week = start_date => ({ id: 'week-x', athlete_id: 'synthetic-x', start_date,
  sessions: [{ id: 's-a', title: 'A', weekday: 0, exercises: [{ id: 'ex-a', sets: 2 }] },
    { id: 's-b', title: 'B', weekday: 2, exercises: [{ id: 'ex-b', sets: 1 }] }] })
const logs = [
  { exercise_id: 'ex-a', set_number: 1, logged_at: '2026-12-07T10:00:00Z' },
  { exercise_id: 'ex-a', set_number: 2, logged_at: '2026-12-07T10:05:00Z' },
]
const project = (start_date, now = '2026-12-09T12:00:00Z', exerciseLogs = logs) =>
  weekSessions({ week: week(start_date), exerciseLogs, athleteId: 'synthetic-x', now })

test('3710: sæt logget før en flyttet startdato tæller stadig i ugens pas', () => {
  assert.deepEqual(project('2026-12-07').sessions.map(s => [s.status, s.done]), [['klaret', 2], ['mangler', 0]])
  const flyttet = project('2026-12-08').sessions
  assert.equal(flyttet[0].done, 2)
  assert.equal(flyttet[0].confirmed, 2)
  assert.equal(flyttet[0].status, 'klaret')
})

test('3710: sæt logget efter en startdato flyttet en uge tilbage tæller også', () => {
  const s = project('2026-11-30', '2026-12-09T12:00:00Z').sessions[0]
  assert.equal(s.done, 2)
  assert.equal(s.status, 'klaret')
})

test('3710: fremtidige tidspunkter, ugyldige datoer og fremmede øvelser tæller stadig ikke', () => {
  const extra = [{ exercise_id: 'ex-b', set_number: 1, logged_at: '2026-12-09T12:00:01Z' },
    { exercise_id: 'ex-b', set_number: 1, logged_at: '2026-12-09' },
    { exercise_id: 'ex-andet', set_number: 1, logged_at: '2026-12-07T10:00:00Z' }]
  const r = project('2026-12-08', '2026-12-09T12:00:00Z', [...logs, ...extra])
  assert.equal(r.sessions[1].done, 0)
  assert.equal(r.sessions[0].done, 2)
})
