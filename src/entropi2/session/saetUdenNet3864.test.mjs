import './sessionSaveRegister.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mountSession } from './sessionView.mjs'
import { dom, button } from './a11y-dom.mjs'
import { loadOfflineSets, saveOfflineSet, newSetClientId, overlayQueuedSets } from '../../offlineSetQueue.js'
import { markNetworkFailure, markNetworkSuccess } from '../../offlineSession.js'
import { rows, calls, reset, mode } from './sessionSaveBoundary.mjs'
const { lavSaetSkrivning } = await import('../../athlete/saetSkrivning.js')

function setup(t, online = true) {
  reset(); markNetworkSuccess()
  const values = new Map(), storage = { getItem: k => values.get(k) ?? null, setItem: (k, v) => values.set(k, v) }
  for (const [key, value] of [['localStorage', storage], ['navigator', { onLine: online }]]) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value, writable: true })
    t.after(() => { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key] })
  }
  const ex = { id: 'lift', name: 'Løft', sets: 3, reps: 5, recommended_weight: 80 }
  const week = { id: 'week', athlete_id: 'synthetic-a', sessions: [{ id: 'session', exercises: [ex] }] }
  const p = { enabled: true, athleteId: 'synthetic-a', currentWeek: week, allWeeks: [week],
    exerciseLogs: [], logInputs: {}, pendingSyncKeys: [], setConfirm: {}, parsePlannedRpe: () => null }
  const set = name => value => { p[name] = typeof value === 'function' ? value(p[name]) : value }
  p.setLogInputs = set('logInputs')
  const ref = { current: {} }, noop = () => {}
  const handlers = () => lavSaetSkrivning({ athlete: { id: p.athleteId }, allWeeks: p.allWeeks, currentWeek: p.currentWeek,
    exerciseLogs: p.exerciseLogs, logInputs: p.logInputs, feedbackInputs: {}, setWriteRef: ref,
    setExerciseLogs: set('exerciseLogs'), setLogInputs: p.setLogInputs, setSetConfirm: set('setConfirm'),
    setPendingSyncCount() { p.pendingSyncKeys = Object.keys(loadOfflineSets(p.athleteId, storage)) },
    setLastLoggedSet: noop, setRestPause: noop, fetchExerciseLogs: noop, setPrToast: noop, setPrToastFading: noop, showFlash: noop })
  p.onLogSet = (...args) => handlers().logDagensPasSet(...args)
  const root = dom(), view = mountSession(root, () => p, { clock: { Date, setInterval: () => 1, clearInterval: noop } })
  t.after(() => { view.dispose(); markNetworkSuccess() })
  view.controller.start()
  const approve = () => { const s = view.controller.state(); return view.controller.approve(s.key,
    { weight: '82,5', reps: '5', rpe: '', note: 'Teknik' }, s.selection.stamp) }
  return { root, p, ex, view, storage, handlers, approve, values }
}

// Ordre 4155: mærket tæller sættene i køen, og passet går videre til næste sæt (før stod det fast i koe-fasen).
const TEKST = '1 sæt venter på net. Det er gemt på telefonen og sendes, når der er net igen.'
const hint = f => f.root.querySelectorAll('p').filter(n => n.textContent === TEKST)

test('saet uden net: koe-fasen siger, at saettet er gemt paa telefonen, knappen er uaendret', async t => {
  const f = setup(t, false)
  assert.equal(hint(f).length, 0)
  await f.approve()
  assert.equal(f.view.controller.state().phase, 'idle')
  assert.equal(f.view.controller.state().next.setNumber, 2)
  const note = hint(f)
  assert.equal(note.length, 1)
  assert.equal(note[0].getAttribute('role'), 'status')
  assert.match(note[0].getAttribute('class'), /hint/)
  assert.match(f.root.textContent, /Venter på net/)
})

test('saet uden net: almindelig fase og et sæt under afsendelse viser ikke teksten', async t => {
  const f = setup(t)
  assert.equal(hint(f).length, 0)
  f.p.onLogSet = () => new Promise(() => {})
  f.approve(); await new Promise(r => setTimeout(r, 0)); f.view.update()
  assert.notEqual(f.view.controller.state().phase, 'queued')
  assert.equal(hint(f).length, 0)
})
