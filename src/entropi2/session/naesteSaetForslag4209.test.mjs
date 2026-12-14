import test from 'node:test'
import assert from 'node:assert/strict'
import { mountSession } from './sessionView.mjs'
import { naesteSaetForslag, rpeVaegt } from './naesteSaetForslag.mjs'
import { dom } from './a11y-dom.mjs'
import { quickSetFixture } from './sessionQuickSetFixture.mjs'

// Ordre 4209: et sæt logges med højst to tryk (RPE og godkend), og forslaget til næste sæt
// står under det loggede sæt. Syntetiske data.
const clock = { Date, setInterval: fn => fn, clearInterval() {} }

test('rpeVaegt bruger appens model: 3 % pr. RPE-trin, rundet til 2,5 kg', () => {
  assert.equal(rpeVaegt(80, 9, 8), 77.5)
  assert.equal(rpeVaegt(100, 7, 8), 102.5)
  assert.equal(rpeVaegt(80, 8, 8), 80)
  assert.equal(rpeVaegt('82,5', '9,5', 8), 80)
  assert.equal(rpeVaegt(80, null, 8), null)
  assert.equal(rpeVaegt(0, 8, 8), null)
})

test('naesteSaetForslag kræver eget RPE og planlagt RPE', () => {
  const next = { exercise: { id: 'e1' }, setNumber: 2 }
  const log = { exercise_id: 'e1', set_number: 1, weight: 80, reps_completed: 5, rpe_actual: 9 }
  assert.equal(naesteSaetForslag({ logs: [log], next, targetRpe: 8 }).weight, 77.5)
  assert.equal(naesteSaetForslag({ logs: [log], next, targetRpe: null }), null)
  assert.equal(naesteSaetForslag({ logs: [{ ...log, rpe_actual: null }], next, targetRpe: 8 }), null)
  assert.equal(naesteSaetForslag({ logs: [{ ...log, exercise_id: 'e2' }], next, targetRpe: 8 }), null)
  assert.equal(naesteSaetForslag({ logs: [{ ...log, skipped: true }], next, targetRpe: 8 }), null)
})

test('topsæt med forudfyldt vægt: RPE og godkend er to tryk, forslaget står under sættet', async t => {
  const f = quickSetFixture(), root = dom()
  f.p.parsePlannedRpe = intensity => (intensity === 'RPE 8' ? 8 : null)
  f.exercise.intensity = 'RPE 8'
  const view = mountSession(root, () => f.p, { clock })
  t.after(() => view.dispose())
  view.controller.start()
  const field = name => root.querySelector(`[data-field="${name}"]`)
  assert.equal(field('weight').value, '80'); assert.equal(field('reps').value, '5')
  assert.equal(root.querySelector('[data-naeste-saet-forslag]'), null, 'intet forslag før første sæt')
  let tryk = 0
  root.querySelector('[data-step="rpe-9"]').dispatch('click'); view.update(); tryk++
  root.querySelector('form').dispatch('submit'); tryk++
  for (let i = 0; i < 5; i++) await Promise.resolve()
  view.update()
  assert.equal(tryk, 2)
  assert.equal(f.calls.length, 1, 'sættet er gemt')
  assert.equal(f.calls[0].input.rpe, '9'); assert.equal(f.calls[0].input.weight, '80')
  assert.equal(view.controller.state().next.setNumber, 2)
  const logget = root.querySelector('[data-loget-saet]'), forslag = root.querySelector('[data-naeste-saet-forslag]')
  assert.ok(logget && forslag, 'det loggede sæt og forslaget vises')
  assert.equal(logget.textContent, 'Sæt 1: 80 kg × 5 · RPE 9')
  assert.equal(forslag.textContent, 'Forslag til sæt 2: 77,5 kg')
  // Back-off: forslaget er ét valgfrit tryk; derefter RPE og godkend.
  root.querySelector('[data-brug-forslag]').dispatch('click'); view.update()
  assert.equal(field('weight').value, '77,5')
  root.querySelector('[data-step="rpe-8"]').dispatch('click'); view.update()
  root.querySelector('form').dispatch('submit')
  for (let i = 0; i < 5; i++) await Promise.resolve()
  view.update()
  assert.equal(f.calls.length, 2); assert.equal(f.calls[1].input.weight, '77.5'); assert.equal(f.calls[1].input.rpe, '8')
  assert.equal(root.querySelector('[data-naeste-saet-forslag]').textContent, 'Forslag til sæt 3: 77,5 kg')
})

test('uden RPE på sættet eller i planen vises intet forslag', async t => {
  const f = quickSetFixture(), root = dom()
  f.p.parsePlannedRpe = () => null
  const view = mountSession(root, () => f.p, { clock })
  t.after(() => view.dispose())
  view.controller.start()
  root.querySelector('[data-step="rpe-9"]').dispatch('click'); view.update()
  root.querySelector('form').dispatch('submit')
  for (let i = 0; i < 5; i++) await Promise.resolve()
  view.update()
  assert.equal(f.calls.length, 1)
  assert.equal(root.querySelector('[data-naeste-saet-forslag]'), null)
})
