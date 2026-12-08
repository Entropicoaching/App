import './sessionSaveRegister.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadOfflineSets, saveOfflineSet, newSetClientId, queueUndoTombstone, orderedOfflineSets } from '../../offlineSetQueue.js'
import { markNetworkSuccess } from '../../offlineSession.js'
import { saveSessionSet } from './sessionSetSave.mjs'
import { calls, reset, mode } from './sessionSaveBoundary.mjs'
const { lavSaetSkrivning } = await import('../../athlete/saetSkrivning.js')

// Ordre 3445: en fortryd-sletning, som serveren afviser, stod forrest i køen for altid.
// Alle senere Entropi 2-sæt blev da liggende på telefonen og naaede aldrig coachen.
function setup(t) {
  reset(); markNetworkSuccess()
  const values = new Map(), storage = { getItem: k => values.get(k) ?? null, setItem: (k, v) => values.set(k, v) }
  for (const [key, value] of [['localStorage', storage], ['navigator', { onLine: true }]]) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value, writable: true })
    t.after(() => { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key] })
  }
  t.after(() => { reset(); markNetworkSuccess() })
  const noop = () => {}
  let exerciseLogs = []
  const handlers = () => lavSaetSkrivning({ athlete: { id: 'synthetic-a' }, allWeeks: [], currentWeek: null,
    exerciseLogs, logInputs: {}, feedbackInputs: {}, setWriteRef: { current: {} },
    setExerciseLogs: v => { exerciseLogs = typeof v === 'function' ? v(exerciseLogs) : v }, setLogInputs: noop, setSetConfirm: noop,
    setPendingSyncCount: noop, setLastLoggedSet: noop, setRestPause: noop, fetchExerciseLogs: noop,
    setPrToast: noop, setPrToastFading: noop, showFlash: noop })
  const payload = { weight: 80, reps_completed: 5, rpe_actual: null, note: null, logged_at: '2026-12-08T10:00:00.000Z' }
  const first = { exerciseId: 'lift', setNumber: 1, payload, clientId: newSetClientId(), sessionOnly: true }
  saveOfflineSet('synthetic-a', 'lift_1', first, storage)
  queueUndoTombstone('synthetic-a', 'lift_1', { exerciseId: 'lift', setNumber: 1, rowId: first.clientId }, storage)
  saveOfflineSet('synthetic-a', 'lift_2', { ...first, setNumber: 2, clientId: newSetClientId() }, storage)
  return { storage, handlers }
}

test('3445: afvist fortryd-sletning parkeres efter graensen, og det naeste saet sendes', async t => {
  const f = setup(t)
  assert.deepEqual(orderedOfflineSets('synthetic-a', f.storage).map(([k]) => k), ['lift_1', 'lift_2'])
  mode('refuseDelete')
  for (let i = 0; i < 6; i++) await f.handlers().flushOfflineSets()
  const queue = loadOfflineSets('synthetic-a', f.storage)
  assert.equal(queue.lift_1, undefined, 'sletningen staar ikke forrest for altid')
  assert.equal(queue.lift_2, undefined, 'saet 2 er sendt')
  assert.deepEqual(calls.filter(c => c.op === 'insert').map(c => c.body.set_number), [2])
})

test('3445: en enkelt afvisning taeller og beholder sletningen til naeste runde', async t => {
  const f = setup(t)
  mode('refuseDelete')
  await f.handlers().flushOfflineSets()
  const queue = loadOfflineSets('synthetic-a', f.storage)
  assert.equal(queue.lift_1.op, 'delete')
  assert.equal(queue.lift_1.failures, 1)
  assert.ok(queue.lift_2, 'saet 2 venter stadig bag sletningen')
  assert.equal(calls.filter(c => c.op === 'insert').length, 0)
})

test('3445: en sletning, der lykkes, frigiver straks det naeste saet', async t => {
  const f = setup(t)
  await f.handlers().flushOfflineSets()
  assert.deepEqual(loadOfflineSets('synthetic-a', f.storage), {})
  assert.deepEqual(calls.filter(c => c.op === 'insert').map(c => c.body.set_number), [2])
})

// Direkte godkendelse bag en parkeret sletning maa heller ikke vente.
test('3445: efter parkering sendes et nyt saet direkte', async t => {
  const f = setup(t)
  mode('refuseDelete')
  for (let i = 0; i < 5; i++) await f.handlers().flushOfflineSets()
  assert.equal(loadOfflineSets('synthetic-a', f.storage).lift_1, undefined)
  const result = await saveSessionSet({ athleteId: 'synthetic-a', exerciseId: 'lift', setNumber: 3,
    payload: { weight: 80, reps_completed: 5 }, storage: f.storage, offline: () => false, confirm: () => {},
    send: () => Promise.resolve({ data: { id: 'row-3' }, error: null }) })
  assert.equal(result.phase, 'saved')
})
