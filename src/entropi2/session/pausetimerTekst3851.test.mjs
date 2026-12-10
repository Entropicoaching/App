import test from 'node:test'
import assert from 'node:assert/strict'
import { mountSession } from './sessionView.mjs'
import { dom } from './a11y-dom.mjs'

async function sourceText(prescription) {
  let now = Date.parse('2026-12-10T12:00:00Z'), id = 0
  const clock = { Date: { now: () => now }, setInterval() { return ++id }, clearInterval() {} }
  const ex = { id: 'a', name: 'Squat', sets: 3, reps: 5, recommended_weight: 60, ...prescription }
  const week = { id: 'week', sessions: [{ id: 'session', exercises: [ex] }] }
  const p = { enabled: true, athleteId: 'synthetic', allWeeks: [week], currentWeek: week,
    exerciseLogs: [], logInputs: {}, setLogInputs() {}, parsePlannedRpe: () => null }
  p.onLogSet = (exercise, set_number) => p.exerciseLogs.push({ exercise_id: 'a', set_number, weight: 60,
    reps_completed: 5, logged_at: new Date(now).toISOString() })
  const root = dom(), view = mountSession(root, () => p, { clock })
  try {
    view.controller.start()
    const s = view.controller.state()
    await view.controller.approve(s.key, { weight: '60', reps: '5', rpe: '' }, s.selection.stamp)
    return root.querySelector('.e2-rest').textContent
  } finally { view.dispose() }
}

test('gyldig pause navngiver programmet og tiden', async () => {
  assert.match(await sourceText({ restSeconds: 120 }), /Efter Squat: 2:00 pause fra dit program\./)
})
test('ugyldig pause siger at coachen ikke har sat en pause', async () => {
  assert.match(await sourceText({ restSeconds: 'abc' }), /Standardpause 2:00 \(din coach har ikke sat en pause\)\./)
})
test('manglende pause bruger standardtid for øvelsen', async () => {
  assert.match(await sourceText({ name: 'Rodning', restSeconds: null }), /Standardpause 1:30 \(din coach har ikke sat en pause\)\./)
})
