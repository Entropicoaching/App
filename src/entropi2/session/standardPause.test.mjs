import test from 'node:test'
import assert from 'node:assert/strict'
import { standardPauseSeconds } from './standardPause.mjs'
import { mountSession } from './sessionView.mjs'
import { dom, button } from './a11y-dom.mjs'
import { parsePlannedRpe } from '../../dashboardShared.js'

test('standardpausen er 120 s til hovedløft og 90 s til resten', () => {
  assert.equal(standardPauseSeconds({ name: 'Squat' }), 120)
  assert.equal(standardPauseSeconds({ name: 'Row' }), 90)
})

function mount(t, extras = {}) {
  const exercises = [
    { id: 'a', name: 'Squat', sets: 3, reps: '5', exercise_order: 1 },
    { id: 'b', name: 'Row', sets: 2, reps: '8', note: 'pause: 45 sek', exercise_order: 2 },
    { id: 'c', name: 'Lunge', sets: 2, reps: '8', exercise_order: 3 },
  ]
  const session = { id: 's', title: 'Syntetisk pas', exercises }
  const week = { id: 'w', athlete_id: 'synthetic-owner', program_id: 'p', start_date: '2026-11-02', week_number: 1, sessions: [session] }
  const now = Date.parse('2026-11-03T12:00:00Z')
  const clock = { Date: { now: () => now }, setInterval: fn => fn, clearInterval() {} }
  const p = { enabled: true, athleteId: week.athlete_id, athlete: { id: week.athlete_id }, currentWeek: week, allWeeks: [week],
    now: new Date(now), getNow: () => new Date(now), exerciseLogs: [], pendingSyncKeys: [], parkedSets: [], logInputs: {}, parsePlannedRpe,
    setLogInputs() {}, onLogSet() { return { phase: 'saved' } }, onSkipSet() {}, onSkipExercise() {}, onUnskipSet() {}, ...extras }
  const root = dom(), view = mountSession(root, () => p, { clock })
  t.after(() => view.dispose())
  button(root, 'Start dagens pas').click()
  return root
}
const text = (root, i) => root.querySelector(`[data-detail="overview-${i}"]`).textContent

test('oversigten viser standardpausen med ordet standard, programmets pause som før', t => {
  const root = mount(t)
  assert.match(text(root, 0), /Pause: 2 min\. \(standard\)/)
  assert.match(text(root, 1), /Pause: 45 sek\./)
  assert.doesNotMatch(text(root, 1), /standard/)
  assert.match(text(root, 2), /Pause: 1 min\. 30 sek\. \(standard\)/)
})

test('enkel visning uden timer viser ingen pause', t => {
  const root = mount(t, { restTimerHidden: true })
  assert.doesNotMatch(text(root, 0), /standard/)
  assert.doesNotMatch(text(root, 2), /Pause:/)
})
