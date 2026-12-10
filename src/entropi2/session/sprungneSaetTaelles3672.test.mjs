// Ordre 3672: "N af M sæt bekræftet" talte sprungne sæt med. Kun bekræftede (ikke sprungne) sæt tælles.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createSessionController } from './sessionModel.mjs'
import { quickSetFixture } from './sessionQuickSetFixture.mjs'

const row = (exercise_id, set_number, extra) => ({ athlete_id: 'quick-athlete', exercise_id, set_number,
  weight: 80, reps_completed: 5, rpe_actual: null, logged_at: new Date().toISOString(), ...extra })

test('pas med ét sprunget og ét bekræftet sæt viser 1 af 4, ikke 2 af 4', () => {
  const f = quickSetFixture()
  f.p.exerciseLogs = [row('quick-a', 1, { skipped: true }), row('quick-a', 2, { skipped: false })]
  const c = createSessionController(() => f.p)
  c.start()
  const s = c.state()
  assert.equal(s.total, 4)
  assert.equal(s.done, 1)
})

test('pas med kun sprungne sæt viser 0 bekræftet', () => {
  const f = quickSetFixture()
  f.p.exerciseLogs = [row('quick-a', 1, { skipped: true }), row('quick-a', 2, { skipped: true })]
  const c = createSessionController(() => f.p)
  c.start()
  assert.equal(c.state().done, 0)
})
