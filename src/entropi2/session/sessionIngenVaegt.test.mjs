import test from 'node:test'
import assert from 'node:assert/strict'
import { mountSession } from './sessionView.mjs'
import { dom } from './a11y-dom.mjs'
import { quickSetFixture } from './sessionQuickSetFixture.mjs'

const TEKST = 'Din coach har ikke sat en vægt. Vælg en vægt, du kan løfte med de gentagelser.'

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

test('øvelse uden planlagt vægt eller med 0 kg siger "Vælg selv vægten" uden for planlinjen', t => {
  for (const w of [null, undefined, '', 0, '0']) {
    const f = setup(t, { recommended_weight: w })
    const plan = planIn(f.root)
    const linjer = plan.querySelectorAll('p').filter(n => n.textContent === TEKST)
    assert.equal(linjer.length, 1, `vægt ${String(w)}`)
    assert.ok(linjer[0].matches('.muted'))
    assert.ok(!linjer[0].matches('.plan'))
  }
})

test('øvelse med planlagt vægt viser ikke teksten', t => {
  const f = setup(t, { recommended_weight: 80 })
  assert.doesNotMatch(planIn(f.root).textContent, /Vælg selv vægten/)
  assert.equal(f.root.querySelector('.plan').textContent, '5 gentagelser · 80 kg')
})
