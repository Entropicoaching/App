import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ExerciseHistoryView from './ExerciseHistoryView.mjs'
import { sessionHistoryProps } from './exerciseHistoryDom.mjs'

// 3876: atletens kurve forklarer 1RM i ord, uden fagordet.
const ex = { id: 'lift', name: 'Løft' }, now = Date.parse('2026-11-04T12:00:00Z')
const rows = [
  { id: 'a', athlete_id: 'synthetic-a', exercise_id: 'lift', set_number: 1, weight: 80, reps_completed: 5, rpe_actual: 8, logged_at: '2026-10-21T10:00:00Z' },
  { id: 'b', athlete_id: 'synthetic-a', exercise_id: 'lift', set_number: 1, weight: 85, reps_completed: 5, rpe_actual: 8, logged_at: '2026-10-28T10:00:00Z' }]
const html = renderToStaticMarkup(h(ExerciseHistoryView,
  sessionHistoryProps({ athleteId: 'synthetic-a', exerciseLogs: rows }, ex, now)))
const kurve = html.slice(html.indexOf('<figure'), html.indexOf('</figure>') + 9)

test('kurven har ordforklaring og ingen 1RM i overskrift eller aria-label', () => {
  assert.ok(kurve.startsWith('<figure'))
  assert.match(kurve, /Cirka hvor meget du kunne løfte én gang \(kg\)\. Regnet ud fra dit bedste sæt hver dag\./)
  assert.match(kurve, /aria-label="Cirka hvor meget du kunne løfte én gang: /)
  assert.doesNotMatch(kurve, /Estimeret 1RM/)
  assert.doesNotMatch(kurve, /–/)
})
