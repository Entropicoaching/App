import test from 'node:test'
import assert from 'node:assert/strict'
import { homeRecord } from './homeRecord.mjs'

// Ordre 3363: et antaget sæt ("Pas lavet") må ikke fortrænge et rigtigt sæt i Hjems rekordvalg.
const athlete = { id: 'synthetic-antaget-owner' }
const now = new Date('2026-11-05T12:00:00Z')
const row = (exercise_id, weight, set_number, extra = {}) => ({
  athlete_id: athlete.id, exercise_id, set_number, weight, reps_completed: 3, skipped: false,
  logged_at: '2026-11-04T12:00:00Z', exercises: { name: 'Squat', sessions: { weeks: { block_name: 'Styrke' } } }, ...extra,
})
const fixture = logs => {
  const currentWeek = { id: 'synthetic-week', athlete_id: athlete.id, block_name: 'Styrke', start_date: '2026-11-02',
    sessions: [{ id: 'synthetic-session', exercises: [{ id: 'synthetic-squat', name: 'Squat', sets: logs.length }] }] }
  const props = { enabled: true, athlete, currentWeek, allWeeks: [currentWeek], exerciseLogs: logs }
  const history = { status: 'ready', complete: true, athleteId: athlete.id,
    rows: [row('synthetic-old', 130, 1, { logged_at: '2025-01-02T10:00:00Z' })] }
  return { props, history }
}

test('et antaget 140 x 3 fortrænger ikke et rigtigt 135 x 3 samme dag', () => {
  const f = fixture([row('synthetic-squat', 135, 1), row('synthetic-squat', 140, 2, { note: 'Pas lavet' })])
  assert.deepEqual(homeRecord(f.props, f.history, now), { lift: 'Squat', weight: 135, reps: 3, date: '2026-11-04' })
})

test('kun antagne sæt giver ingen rekord og ingen fejl', () => {
  const f = fixture([row('synthetic-squat', 140, 1, { note: 'Pas lavet' }), row('synthetic-squat', 145, 2, { note: 'Pas lavet' })])
  assert.equal(homeRecord(f.props, f.history, now), null)
})
