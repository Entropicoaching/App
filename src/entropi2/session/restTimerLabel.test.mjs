import test from 'node:test'
import assert from 'node:assert/strict'
import { mountSession } from './sessionView.mjs'
import { dom } from './a11y-dom.mjs'

test('pauseuret: knappen hedder "Start pausen forfra", ingen knap hedder "Nulstil"', async () => {
  let now = Date.parse('2026-11-03T12:00:00Z'), id = 0
  const clock = { Date: { now: () => now }, setInterval() { return ++id }, clearInterval() {} }
  const ex = { id: 'a', name: 'Løft', sets: 8, reps: 5, recommended_weight: 60 }
  const week = { id: 'week', sessions: [{ id: 'session', exercises: [ex] }] }
  const p = { enabled: true, athleteId: 'synthetic', allWeeks: [week], currentWeek: week,
    exerciseLogs: [], logInputs: {}, setLogInputs() {}, parsePlannedRpe: () => null,
    onLogSet(e, n) { p.exerciseLogs.push({ exercise_id: 'a', set_number: n, weight: 60, reps_completed: 5, logged_at: new Date(now).toISOString() }) } }
  const root = dom(), view = mountSession(root, () => p, { clock })
  view.controller.start()
  const s = view.controller.state()
  await view.controller.approve(s.key, { weight: '60', reps: '5', rpe: '' }, s.selection.stamp)
  const labels = [...root.querySelector('.e2-rest').querySelectorAll('button')].map(b => b.textContent)
  assert.ok(labels.includes('Start pausen forfra'), labels.join('|'))
  assert.ok(!labels.includes('Nulstil'), labels.join('|'))
})
