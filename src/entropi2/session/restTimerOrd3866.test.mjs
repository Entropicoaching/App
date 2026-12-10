import test from 'node:test'
import assert from 'node:assert/strict'
import { createRestTimer } from './restTimer.mjs'
import { dom, button } from './a11y-dom.mjs'

function fixture() {
  let now = Date.parse('2026-12-10T12:00:00Z')
  const clock = { Date: { now: () => now }, navigator: {},
    setInterval: () => 1, clearInterval: () => {} }
  const root = dom(), view = createRestTimer(root.ownerDocument, clock)
  root.append(view.node)
  const exercise = Object.freeze({ id: 'ex', name: 'Synthetic lift', sets: 4, restSeconds: 90 })
  const state = { open: true, summary: false, selection: { stamp: 'plan' },
    session: { id: 'session', exercises: [exercise] }, logs: [] }
  const props = Object.freeze({})
  view.update(state, props)
  state.logs = Object.freeze([{ exercise_id: 'ex', set_number: 1, logged_at: new Date(now).toISOString() }])
  view.update(state, props)
  return view
}

test('pauseuret bruger almindelige ord paa knapper og statuslinje', () => {
  const view = fixture(), text = () => view.node.textContent
  for (const label of ['Stop uret', 'Start pausen forfra', '+30 sekunder']) assert.ok(button(view.node, label), label)
  button(view.node, 'Stop uret').click()
  assert.ok(button(view.node, 'Start uret igen'))
  assert.match(text(), /Uret står stille\. Tryk Start uret igen, når du er klar\./)
  assert.ok(!text().replace('+30 sekunder', '').includes('+30 s'))
  assert.ok(!/Fortsæt/.test(text().replace('Pausen er slut. Fortsæt, når du er klar.', '')))
  button(view.node, 'Start uret igen').click()
  assert.ok(button(view.node, 'Stop uret'))
})
