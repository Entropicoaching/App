import test from 'node:test'
import assert from 'node:assert/strict'
import { mountSession } from './sessionView.mjs'
import { setSuggestion } from './sessionModel.mjs'
import { dom, button } from './a11y-dom.mjs'
import { quickSetFixture } from './sessionQuickSetFixture.mjs'

// Ordre 3839: første sæt uden planvægt får sidste gangs vægt, mærket "Som sidst". Syntetiske data.
const last = (extra = {}) => ({ athlete_id: 'quick-athlete', exercise_id: 'gammel', set_number: 1, weight: 77.5,
  reps_completed: 4, logged_at: '2026-12-01T10:00:00Z', ...extra })
function withLast(plan, rows = [last()]) {
  const f = quickSetFixture()
  f.exercise.recommended_weight = plan
  f.p.lastSetsByName = { 'loeft a': rows }
  return f
}

test('no plan weight: first set gets last weight, reps only from the plan', () => {
  for (const plan of [undefined, null, 0, '']) {
    const { p, exercise } = withLast(plan)
    assert.deepEqual(setSuggestion(p, { exercise, setNumber: 1 }), { weight: '77.5', reps: '5', label: 'Som sidst' }, String(plan))
  }
})

test('plan weight and earlier sets in the session win over last time', () => {
  const planned = withLast(80)
  assert.equal(setSuggestion(planned.p, { exercise: planned.exercise, setNumber: 1 }).label, 'Som planlagt')
  const { p, exercise } = withLast(null)
  p.exerciseLogs = [{ athlete_id: p.athleteId, exercise_id: exercise.id, set_number: 1, weight: 70, reps_completed: 5 }]
  assert.deepEqual(setSuggestion(p, { exercise, setNumber: 2 }), { weight: '70', reps: '5', label: 'Som sidste sæt' })
})

test("the app's own suggestion wins over last time", () => {
  const { p, exercise } = withLast(null)
  p.suggestNextWeight = () => ({ weight: 82.5 })
  assert.equal(setSuggestion(p, { exercise, setNumber: 1 }).label, 'Som planlagt')
})

test('no usable last set leaves the field empty', () => {
  for (const rows of [[], [last({ skipped: true })], [last({ athlete_id: 'other' })], [last({ reps_completed: 0 })]]) {
    const { p, exercise } = withLast(null, rows)
    assert.deepEqual(setSuggestion(p, { exercise, setNumber: 1 }).weight, '', JSON.stringify(rows))
  }
})

test('the view marks "Som sidst", needs a press to log, and drops the mark when edited', async t => {
  const f = withLast(null), root = dom()
  const view = mountSession(root, () => f.p, { clock: { Date, setInterval: fn => fn, clearInterval() {} } })
  t.after(() => view.dispose())
  view.controller.start()
  const field = root.querySelector('[data-field="weight"]')
  assert.equal(field.value, '77,5'); assert.ok(button(root, 'Som sidst'))
  assert.ok(root.querySelector('[data-as-last]')); assert.equal(f.calls.length, 0); assert.deepEqual(f.p.logInputs, {})
  field.value = '80'; field.dispatch('input'); view.update()
  assert.ok(button(root, 'Godkendt')); assert.equal(root.querySelector('[data-as-last]'), null)
})

test('the mark follows the weight even when Hjem already filled other reps', async t => {
  const f = withLast(null), root = dom()
  f.p.logInputs = { 'quick-a_1': { weight: '77.5', reps: '6' } }
  const view = mountSession(root, () => f.p, { clock: { Date, setInterval: fn => fn, clearInterval() {} } })
  t.after(() => view.dispose())
  view.controller.start()
  assert.ok(root.querySelector('[data-as-last]')); assert.ok(button(root, 'Godkendt'))
})
