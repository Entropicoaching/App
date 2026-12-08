// Ordre 3317: et sæt gemt med "Pas lavet" bærer planens RPE, ikke atletens. De sidste RPE-beregninger
// (ugefeedback, højeste RPE, sidst logget, fire uger) skal holde antagne sæt ude. Rigtig RPE er uændret.
// Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { summarizeWeek } from '../../athlete/ugeFeedback.js'
import { sessionSummary } from './sessionSummary.mjs'
import { lavProfilTal } from '../../dashboard/profilTal.js'
import { fourWeekRpe, buildFourWeeks } from '../../dashboard/coachFourWeeks.mjs'

const PAS = 'Pas lavet'
const now = Date.parse('2026-11-03T12:00:00Z')
const MARKOER = '\n[appData2-rpe-v1:plan]'

test('ugefeedback: antaget sæt tæller ikke i RPE, rigtigt sæt uændret', () => {
  const week = { start_date: '2026-11-02', sessions: [{ id: 's1', title: 'Mandag', exercises: [{ id: 'e1', name: 'Squat', sets: 2, reps: '5', recommended_weight: 100 }] }] }
  const rigtigt = { exercise_id: 'e1', weight: 100, reps_completed: 5, rpe: 9, note: null }
  const antaget = { exercise_id: 'e1', weight: 100, reps_completed: 5, rpe: 7, note: PAS }
  const blandet = summarizeWeek(week, [rigtigt, antaget]).rpe
  assert.equal(blandet.saetMedRpe, 1); assert.equal(blandet.max, 9)
  const kunPas = summarizeWeek(week, [antaget, { ...antaget, note: PAS + MARKOER }]).rpe
  assert.equal(kunPas.saetMedRpe, 0); assert.equal(kunPas.max, null)
  assert.equal(summarizeWeek(week, [rigtigt]).rpe.max, 9)
})

test('højeste RPE: antaget sæt giver ingen RPE, men tæller som klaret', () => {
  const session = { exercises: [{ id: 'e1', name: 'Squat', sets: 2 }] }
  const p = { athleteId: 'synthetic' }
  const row = (n, extra) => ({ exercise_id: 'e1', set_number: n, athlete_id: 'synthetic', weight: 60, reps_completed: 5, logged_at: '2026-11-03T10:00:00Z', ...extra })
  const blandet = sessionSummary(session, [row(1, { rpe_actual: 9, note: null }), row(2, { rpe_actual: 7, note: PAS })], p, now)
  assert.equal(blandet.highestRpe, '9'); assert.equal(blandet.done, 2)
  const kunPas = sessionSummary(session, [row(1, { rpe_actual: 7, note: PAS }), row(2, { rpe_actual: 7, note: PAS })], p, now)
  assert.equal(kunPas.highestRpe, null); assert.equal(kunPas.done, 2)
})

test('sidst logget: Pas lavet viser vægt og reps, men ingen RPE', () => {
  const log = (at, extra) => ({ exercises: { name: 'Squat' }, weight: 100, reps_completed: 5, logged_at: at, ...extra })
  const kunPas = lavProfilTal({ athleteLogs: [log('2026-11-03T10:00:00Z', { rpe_actual: 7, note: PAS })], athleteWeightLogs: [] })
  assert.equal(kunPas.lastLogPerExercise.Squat[0].weight, 100); assert.equal(kunPas.lastLogPerExercise.Squat[0].reps_completed, 5)
  assert.equal(kunPas.lastLogPerExercise.Squat[0].rpe_actual, null)
  const rigtigt = lavProfilTal({ athleteLogs: [log('2026-11-03T10:00:00Z', { rpe_actual: 8.5, note: null })], athleteWeightLogs: [] })
  assert.equal(rigtigt.lastLogPerExercise.Squat[0].rpe_actual, 8.5)
})

test('fire uger: delta mod plan er null for antaget sæt, uændret for rigtigt', () => {
  const base = { rpe_planned: 7, exercises: { name: 'Squat' } }
  assert.equal(fourWeekRpe({ ...base, rpe_actual: 9, note: null }), 2)
  assert.equal(fourWeekRpe({ ...base, rpe_actual: 7, note: PAS }), null)
  assert.equal(fourWeekRpe({ ...base, rpe_actual: 7, note: PAS + MARKOER }), null)
  const reads = { logs: { status: 'ready', athleteId: 'a', rows: [{ athlete_id: 'a', logged_at: '2026-11-03T10:00:00Z', rpe_actual: 7, rpe_planned: 7, note: PAS, exercises: { name: 'Squat' } }] } }
  assert.equal(buildFourWeeks({ athleteId: 'a', reads, today: '2026-11-03' }).weeks[0].logs[0].delta, null)
})
