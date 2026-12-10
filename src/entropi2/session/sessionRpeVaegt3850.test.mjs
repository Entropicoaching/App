import test from 'node:test'
import assert from 'node:assert/strict'
import { mountSession } from './sessionView.mjs'
import { intensityLine, NO_WEIGHT_LINE } from './planIntensity.mjs'
import { dom } from './a11y-dom.mjs'
import { quickSetFixture } from './sessionQuickSetFixture.mjs'

// Ordre 3850: RPE forklares i planen, og tom vægt får en rolig linje. Syntetiske data.
const clock = { Date, setInterval: fn => fn, clearInterval() {} }
const EXPLAIN = '(hvor hårdt sættet skal føles, 10 = maks)'
const text = root => root.textContent ?? ''

function mountWith(extra, plan = null, lastRows) {
  const f = quickSetFixture()
  Object.assign(f.exercise, { recommended_weight: plan, ...extra })
  if (lastRows) f.p.lastSetsByName = { 'loeft a': lastRows }
  const root = dom()
  const view = mountSession(root, () => f.p, { clock })
  view.controller.start()
  return { f, root, view }
}

test('intensityLine forklarer kun RPE med præfiks', () => {
  assert.equal(intensityLine('RPE 8'), `Planlagt RPE 8 ${EXPLAIN}`)
  assert.equal(intensityLine('rpe 7,5'), `Planlagt RPE 7,5 ${EXPLAIN}`)
  assert.equal(intensityLine('RPE 7-8'), `Planlagt RPE 7-8 ${EXPLAIN}`)
  assert.equal(intensityLine('80 % af 1RM'), 'Intensitet: 80 % af 1RM')
  assert.equal(intensityLine('Let'), 'Intensitet: Let')
  assert.equal(intensityLine('RPE'), 'Intensitet: RPE')
})

test('sættet viser den forklarede RPE, andre værdier uændret', t => {
  const a = mountWith({ intensity: 'RPE 8' }, 80); t.after(() => a.view.dispose())
  assert.ok(text(a.root).includes(`Planlagt RPE 8 ${EXPLAIN}`))
  const b = mountWith({ intensity: '80 %' }, 80); t.after(() => b.view.dispose())
  assert.ok(text(b.root).includes('Intensitet: 80 %'))
  assert.ok(!text(b.root).includes('Planlagt RPE'))
})

test('oversigten forklarer RPE og viser andre intensiteter uændret', t => {
  const f = mountWith({ intensity: 'RPE 8' }, 80); t.after(() => f.view.dispose())
  const fold = f.root.querySelector('[data-session-overview]')
  assert.ok(fold, 'oversigt')
  assert.ok(text(fold).includes(`Planlagt RPE 8 ${EXPLAIN}`))
  const g = mountWith({ intensity: '80 %' }, 80); t.after(() => g.view.dispose())
  assert.ok(text(g.root.querySelector('[data-session-overview]')).includes('Intensitet: 80 %'))
})

test('vægt: planvægt eller Som sidst skjuler linjen, ingen af dem viser den', t => {
  const plan = mountWith({}, 80); t.after(() => plan.view.dispose())
  assert.equal(plan.root.querySelector('[data-no-plan-weight]'), null)
  const last = mountWith({}, null, [{ athlete_id: 'quick-athlete', exercise_id: 'gammel', set_number: 1, weight: 77.5, reps_completed: 4, logged_at: '2026-12-01T10:00:00Z' }])
  t.after(() => last.view.dispose())
  assert.equal(last.root.querySelector('[data-no-plan-weight]'), null)
  for (const empty of [null, 0, '']) {
    const none = mountWith({}, empty); t.after(() => none.view.dispose())
    assert.ok(none.root.querySelector('[data-no-plan-weight]'), String(empty))
    assert.ok(text(none.root).includes(NO_WEIGHT_LINE))
    assert.ok(text(none.root).includes('Skriv 0 kg ved en øvelse uden ekstra vægt.'))
  }
})
