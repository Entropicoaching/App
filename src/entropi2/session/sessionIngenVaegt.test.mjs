import test from 'node:test'
import assert from 'node:assert/strict'
import { mountSession } from './sessionView.mjs'
import { dom } from './a11y-dom.mjs'
import { NO_WEIGHT_LINE } from './planIntensity.mjs'
import { quickSetFixture } from './sessionQuickSetFixture.mjs'

const TEKST = 'Ingen vægt i planen. Vælg selv vægten.'

function setup(t, exercise) {
  const f = quickSetFixture(), root = dom(), timers = new Set()
  Object.assign(f.exercise, exercise)
  const view = mountSession(root, () => f.p, { clock: {
    Date: { now: () => Date.parse('2026-11-03T12:00:00Z') },
    setInterval(fn) { timers.add(fn); return fn }, clearInterval(fn) { timers.delete(fn) }
  } })
  t.after(() => { view.dispose(); assert.equal(timers.size, 0) })
  view.controller.start()
  return { ...f, root }
}

const planIn = root => root.querySelectorAll('section').find(n => n.getAttribute('aria-label') === 'Planlagt belastning')

test('øvelse uden planlagt vægt eller med 0 kg viser kun én tekst om det, ikke i planlinjen (3850s tekst vinder)', t => {
  for (const w of [null, undefined, '', 0, '0']) {
    const f = setup(t, { recommended_weight: w })
    const plan = planIn(f.root)
    assert.ok(!plan.textContent.includes(TEKST), 'vægt ' + String(w))
    assert.ok(!f.root.textContent.includes(TEKST))
    assert.equal(f.root.querySelectorAll('[data-no-plan-weight]').length, 1)
    assert.ok(f.root.textContent.includes(NO_WEIGHT_LINE))
  }
})

test('øvelse med planlagt vægt viser ikke teksten', t => {
  const f = setup(t, { recommended_weight: 80 })
  assert.doesNotMatch(planIn(f.root).textContent, /Vælg selv vægten/)
  assert.equal(f.root.querySelector('.plan').textContent, '5 gentagelser · 80 kg')
})
