// Ordre 3326: når alle pas står "Pas lavet", åbner ugens check-in selv, også med øvelser uden reps-tal (AMRAP, "30 sek", "3x5").
import test from 'node:test'
import assert from 'node:assert/strict'
import { planlagteSaet } from './enkelPas.mjs'
import { programUge } from '../home/checkinAabnerUge.mjs'
import { weekSessions } from '../session/weekSessions.mjs'

const ATLET = 'synthetic-3326'
const now = new Date('2026-12-03T15:00:00Z')
const rpe = () => null
const squat = { id: 'e1', name: 'Squat', sets: 2, reps: '5', intensity: 'RPE 8', recommended_weight: 80 }
const amrap = { id: 'e2', name: 'AMRAP', sets: 1, reps: 'AMRAP' }
const tid = { id: 'e3', name: 'Planke', sets: 2, reps: '30 sek' }
const tekstSaet = { id: 'e4', name: 'Bænk', sets: '3x5', reps: '5' }
const tre = { id: 'e5', name: 'Mixet', sets: 1, reps: '10/8/6' }
const uge = sessions => ({ id: 'w1', athlete_id: ATLET, start_date: '2026-11-30', sessions })
const logsFor = (week, dag = '2026-12-01') => week.sessions.flatMap(s => planlagteSaet(s, [], rpe)
  .map(x => ({ athlete_id: ATLET, exercise_id: x.exerciseId, set_number: x.setNumber, logged_at: `${dag}T10:00:00Z`, skipped: false, note: x.input.note })))
const aaben = (week, exerciseLogs) => programUge({ enabled: true, athleteId: ATLET, allWeeks: [week], exerciseLogs, now })

test('3326: AMRAP, tidssæt og blandet uge åbner check-in efter Pas lavet', () => {
  for (const exercises of [[squat, amrap], [squat, tid], [squat, tre], [squat, amrap, tid, tre]]) {
    const week = uge([{ id: 's1', title: 'Pas 1', weekday: 0, exercises }, { id: 's2', title: 'Pas 2', weekday: 2, exercises: [{ ...squat, id: 'e9' }] }])
    const res = aaben(week, logsFor(week))
    assert.equal(res?.allDone, true, JSON.stringify(exercises.map(e => e.reps)))
  }
})

test('3326: sætantal som tekst ("3x5") gør ikke ugen til dataMissing', () => {
  const week = uge([{ id: 's1', title: 'Pas 1', weekday: 0, exercises: [squat, tekstSaet] }])
  const res = weekSessions({ week, exerciseLogs: logsFor(week), athleteId: ATLET, now })
  assert.equal(res.sessions[0].dataMissing, false)
  assert.equal(res.sessions[0].status, 'klaret')
  assert.equal(aaben(week, logsFor(week))?.allDone, true)
})

test('3326: uden Pas lavet-mærke eller med et manglende tal-sæt er passet uændret', () => {
  const week = uge([{ id: 's1', title: 'Pas 1', weekday: 0, exercises: [squat, amrap] }])
  const loggede = logsFor(week).map(l => ({ ...l, note: null }))
  assert.notEqual(aaben(week, loggede)?.allDone, true, 'loggede pas uden mærke: tekst-sæt mangler, så ugen kan ikke afgøres klaret')
  assert.equal(weekSessions({ week, exerciseLogs: loggede, athleteId: ATLET, now }).sessions[0].status, 'delvist')
  const manglerEt = logsFor(week).slice(1)
  assert.equal(weekSessions({ week, exerciseLogs: manglerEt, athleteId: ATLET, now }).sessions[0].status, 'delvist')
})

test('3326: konflikt mellem sprunget og bekræftet er stadig ukendt', () => {
  const week = uge([{ id: 's1', title: 'Pas 1', weekday: 0, exercises: [squat, amrap] }])
  const logs = [...logsFor(week), { athlete_id: ATLET, exercise_id: 'e1', set_number: 1, logged_at: '2026-12-01T11:00:00Z', skipped: true }]
  assert.equal(weekSessions({ week, exerciseLogs: logs, athleteId: ATLET, now }).sessions[0].dataMissing, true)
})
