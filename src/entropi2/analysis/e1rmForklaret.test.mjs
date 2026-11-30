import test from 'node:test'
import assert from 'node:assert/strict'
import Analysis from './testRender.mjs'

const now = new Date('2026-11-04T12:00:00Z')
const row = (id, day, weight, reps, extra = {}) => ({
  id, exercise_id: id, logged_at: day, weight, reps_completed: reps, rpe_actual: 8, rpe_source: 'athlete',
  exercises: { name: 'Squat', sessions: { weeks: { block_name: 'Styrke' } } }, ...extra,
})
const logs = [row('a', '2026-10-01T10:00:00Z', 120, 3), row('b', '2026-11-03T10:00:00Z', 110, 5)]

test('ordre 2628: RPE-kortet forklarer RPE i samme kort', () => {
  const dom = Analysis({ entropi2: true, now, fremgangLogs: logs })
  const view = dom.querySelectorAll('[data-analysis-rpe]')[0]
  assert.match(view.textContent, /RPE: hvor hårdt sættet var, 10 er maks/)
})

test('ordre 2628: rekordkortet forklarer e1RM som skøn ud fra dine sæt', () => {
  const dom = Analysis({ entropi2: true, now, fremgangLogs: logs })
  const view = dom.querySelectorAll('[data-analysis-records]')[0]
  assert.match(view.textContent, /Bedste e1RM/)
  assert.match(view.textContent, /e1RM: skønnet 1RM ud fra dine sæt/)
})
