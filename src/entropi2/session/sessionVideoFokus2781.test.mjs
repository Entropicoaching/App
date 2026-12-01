import test from 'node:test'
import assert from 'node:assert/strict'
import { mountSession } from './sessionView.mjs'
import { dom } from './a11y-dom.mjs'
import { quickSetFixture } from './sessionQuickSetFixture.mjs'

// Ordre 2781: passet viser én linje med coachens fokus ved øvelsen, kun når der findes et fokus.
function setup(t, videoFocusFor) {
  const f = quickSetFixture(), root = dom()
  f.p.videoFocusFor = videoFocusFor
  const view = mountSession(root, () => f.p, { clock: { Date: { now: () => Date.parse('2026-12-02T12:00:00Z') },
    setInterval: fn => fn, clearInterval() {} } })
  t.after(() => view.dispose())
  view.controller.start()
  return { f, root }
}
test('fokus vises som én linje, og øvelsens navn gives videre', t => {
  const seen = []
  const { f, root } = setup(t, (name, now) => { seen.push([name, now]); return 'Hold brystet oppe' })
  const lines = root.querySelectorAll('[data-video-fokus]')
  assert.equal(lines.length, 1)
  assert.equal(lines[0].textContent, 'Coachens fokus: Hold brystet oppe')
  assert.equal(seen[0][0], f.exercise.name)
  assert.equal(seen[0][1], Date.parse('2026-12-02T12:00:00Z'))
})
test('intet fokus eller ingen læser giver ingen linje', t => {
  for (const reader of [() => null, undefined]) assert.equal(setup(t, reader).root.querySelectorAll('[data-video-fokus]').length, 0)
})
