import test from 'node:test'
import assert from 'node:assert/strict'
import { createRestTimer } from './restTimer.mjs'
import { dom, button } from './a11y-dom.mjs'

// Ordre 3418: telefonens ur kan stilles tilbage midt i passet (manuelt eller ved netværkstid).
function fixture(seconds = 90) {
  let now = Date.parse('2026-12-08T12:00:00Z'), id = 0
  const callbacks = new Map(), signals = []
  const clock = { Date: { now: () => now },
    navigator: { vibrate: value => signals.push(value) },
    setInterval: fn => { callbacks.set(++id, fn); return id },
    clearInterval: key => callbacks.delete(key) }
  const root = dom(), view = createRestTimer(root.ownerDocument, clock)
  root.append(view.node)
  const exercise = Object.freeze({ id: 'ex', name: 'Syntetisk løft', sets: 4, restSeconds: seconds })
  const state = { open: true, summary: false, selection: { stamp: 'plan' },
    session: { id: 'session', exercises: [exercise] }, logs: [] }
  const props = Object.freeze({})
  view.update(state, props)
  const confirm = set => Object.freeze({ exercise_id: 'ex', set_number: set, logged_at: new Date(now).toISOString() })
  const update = () => view.update(state, props)
  const advance = ms => { now += ms; for (const callback of [...callbacks.values()]) callback() }
  const text = () => view.node.querySelector('[role="timer"]').textContent
  return { view, state, confirm, update, advance, text, signals }
}

test('ur sat tilbage under pausen: uret viser ikke mere end den tilbageværende pause', () => {
  const f = fixture(90)
  try {
    f.state.logs = Object.freeze([f.confirm(1)]); f.update()
    f.advance(10000)
    assert.equal(f.text(), '1:20')
    f.advance(-600000)
    assert.equal(f.text(), '1:20')
    f.advance(80000)
    assert.equal(f.text(), '0:00'); assert.deepEqual(f.signals, [150])
  } finally { f.view.dispose() }
})

test('ur sat tilbage: næste godkendte sæt starter stadig en ny pause', () => {
  const f = fixture(90)
  try {
    f.state.logs = Object.freeze([f.confirm(1)]); f.update()
    f.advance(100000)
    assert.equal(f.text(), '0:00')
    f.advance(-3600000); f.update()
    f.advance(5000)
    f.state.logs = Object.freeze([...f.state.logs, f.confirm(2)]); f.update()
    assert.equal(f.text(), '1:30')
  } finally { f.view.dispose() }
})
