import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyResults, planFingerprint, readPlans } from './athleteMeetModel.mjs'
import { clearDraft, draftKey, loadDraft, moveLegacyDraft, saveDraft } from './athleteMeetDraft.mjs'
import { planLift } from '../meetModel.mjs'
import { memoryStorage } from '../../checkin/syntheticReact.mjs'

const key = draftKey('synthetic-athlete', 'synthetic-meet'), fingerprint = 'synthetic-plan'

test('keys separate athletes and meets, not plan revisions, and reject ambiguous identity encoding', () => {
  for (const values of [['other', 'synthetic-meet'], ['synthetic-athlete', 'other']])
    assert.notEqual(draftKey(...values), key)
  assert.equal(draftKey('synthetic-athlete', 'synthetic-meet', 'v2'), key)
  assert.notEqual(draftKey('a:b', 'c'), draftKey('a', 'b:c'))
  for (const bad of ['', ' ', null, 1, 'x'.repeat(129), '\uD800'])
    for (let index = 0; index < 2; index++) {
      const values = ['a', 'b']; values[index] = bad; assert.equal(draftKey(...values), null)
    }
})

// Ordre 3212: coachen retter planen på stævnedagen; atletens afgørelser må ikke forsvinde.
const plansOf = (lifts = { squat: 200, bench: 100, deadlift: 250 }) => readPlans(Object.fromEntries(
  Object.entries(lifts).map(([lift, e1RM]) => [lift, planLift({ e1RM })])))

test('3212: a revised plan keeps every decision whose lift and attempt weight still exist', () => {
  const storage = memoryStorage(), before = plansOf(), after = structuredClone(before)
  const results = emptyResults(); results.squat = ['good', 'miss', 'pending']; results.bench = ['good', 'pending', 'pending']
  saveDraft(key, planFingerprint(before), results, storage)
  after.squat.attempts[2] += 2.5; after.bench.attempts[1] += 2.5
  assert.deepEqual(loadDraft(key, planFingerprint(after), storage), { status: 'replanned', results })
  assert.equal(storage.calls.filter(([op]) => op === 'set').length, 1)
})

test('3212: a removed lift or a changed weight sets aside only its own decisions', () => {
  const storage = memoryStorage(), before = plansOf()
  const results = emptyResults(); results.squat = ['good', 'good', 'miss']; results.bench = ['good', 'miss', 'pending']; results.deadlift = ['good', 'pending', 'pending']
  saveDraft(key, planFingerprint(before), results, storage)
  const removed = plansOf({ squat: 200, deadlift: 250 })
  assert.deepEqual(loadDraft(key, planFingerprint(removed), storage),
    { status: 'replanned-partial', results: { ...results, bench: ['pending', 'pending', 'pending'] } })
  const heavier = structuredClone(before); heavier.squat.attempts[1] += 5
  assert.deepEqual(loadDraft(key, planFingerprint(heavier), storage),
    { status: 'replanned-partial', results: { ...results, squat: ['good', 'pending', 'miss'] } })
})

test('3212: a draft under the old revision key moves once to the new key and is never overwritten', () => {
  const storage = memoryStorage(), plan = planFingerprint(plansOf())
  const old = 'entropi2:staevne:atlet:v1:synthetic-athlete:synthetic-meet:2026-12-07T08%3A00%3A00'
  const results = emptyResults(); results.squat = ['good', 'miss', 'pending']
  storage.data.set(old, JSON.stringify({ version: 1, plan, results }))
  assert.equal(moveLegacyDraft('synthetic-athlete', 'synthetic-meet', '2026-12-07T08:00:00', storage), true)
  assert.equal(storage.data.has(old), false)
  assert.deepEqual(loadDraft(key, plan, storage), { status: 'saved', results })
  storage.data.set(old, JSON.stringify({ version: 1, plan, results: emptyResults() }))
  assert.equal(moveLegacyDraft('synthetic-athlete', 'synthetic-meet', '2026-12-07T08:00:00', storage), false)
  assert.deepEqual(loadDraft(key, plan, storage).results, results)
  for (const bad of ['{', JSON.stringify({ version: 2, plan, results })]) {
    const fresh = memoryStorage(); fresh.data.set(old, bad)
    assert.equal(moveLegacyDraft('synthetic-athlete', 'synthetic-meet', '2026-12-07T08:00:00', fresh), false)
    assert.equal(fresh.data.get(old), bad)
  }
  assert.equal(moveLegacyDraft('synthetic-athlete', 'synthetic-meet', undefined, memoryStorage()), false)
  assert.equal(moveLegacyDraft('synthetic-athlete', 'synthetic-meet', 'v1', null), false)
})

test('storage round trip strips unknown fields, reads do not write and clearing preserves other namespaces', () => {
  const storage = memoryStorage(), results = emptyResults()
  results.squat = ['good', 'miss', 'pending']; results.extra = 'ignored'
  assert.equal(saveDraft(key, fingerprint, results, storage), true)
  const loaded = loadDraft(key, fingerprint, storage)
  assert.deepEqual(loaded, { status: 'saved', results: { ...emptyResults(), squat: ['good', 'miss', 'pending'] } })
  loaded.results.squat[0] = 'miss'
  assert.equal(loadDraft(key, fingerprint, storage).results.squat[0], 'good')
  const other = draftKey('other', 'synthetic-meet')
  saveDraft(other, fingerprint, emptyResults(), storage)
  assert.equal(clearDraft(key, storage), true)
  assert.equal(loadDraft(key, fingerprint, storage).status, 'empty')
  assert.equal(storage.data.get('unrelated-key'), 'preserved')
  assert.equal(loadDraft(other, fingerprint, storage).status, 'saved')
  assert.ok(storage.calls.every(([, used]) => used === key || used === other))
})

test('every exported storage helper refuses foreign, malformed and noncanonical keys before IO', () => {
  const storage = memoryStorage()
  for (const bad of [null, '', 'unrelated-key', 'entropi2:staevne:atlet:v1:a:b',
    'entropi2:staevne:atlet:v1:%61:b:c', 'entropi2:staevne:atlet:v1:%ZZ:b:c',
    'entropi2:staevne:atlet:v1:a:b:c:d', 'entropi2:staevne:atlet:v1::b:c', 'entropi2:staevne:atlet:v1:a:b:c',
    'entropi2:staevne:atlet:v2:a', 'entropi2:staevne:atlet:v2:%61:b', 'entropi2:staevne:atlet:v2:a:b:c', 'entropi2:staevne:atlet:v2::b']) {
    assert.equal(loadDraft(bad, fingerprint, storage).status, 'unavailable')
    assert.equal(saveDraft(bad, fingerprint, emptyResults(), storage), false)
    assert.equal(clearDraft(bad, storage), false)
  }
  for (const bad of [null, '', 'x'.repeat(20001)]) {
    assert.equal(loadDraft(key, bad, storage).status, 'unavailable')
    assert.equal(saveDraft(key, bad, emptyResults(), storage), false)
  }
  assert.equal(saveDraft(key, fingerprint, {}, storage), false)
  assert.deepEqual(storage.calls, [])
})

test('changed plan, corrupt JSON, unsupported version and malformed outcomes are never silently reused or overwritten', () => {
  const storage = memoryStorage(), results = emptyResults(); results.squat[0] = 'good'
  saveDraft(key, fingerprint, results, storage)
  const saved = storage.data.get(key)
  assert.deepEqual(loadDraft(key, 'changed-plan', storage), { status: 'changed', results: emptyResults() })
  assert.equal(storage.data.get(key), saved)
  for (const raw of ['{', 'null', '[]', 'x'.repeat(50001), JSON.stringify({ version: 2, plan: fingerprint, results }),
    JSON.stringify({ version: 1, plan: fingerprint, results: {} }), JSON.stringify({ version: 1, results })]) {
    storage.data.set(key, raw)
    assert.deepEqual(loadDraft(key, fingerprint, storage), { status: 'unavailable', results: emptyResults() })
    assert.equal(storage.data.get(key), raw)
  }
  assert.equal(storage.calls.filter(([op]) => op === 'set').length, 1)
})

test('denied storage getters, reads, quota and deletion errors stay contained with no fallback', () => {
  const denied = { getItem() { throw Error('synthetic read') }, setItem() { throw Error('synthetic quota') }, removeItem() { throw Error('synthetic removal') } }
  for (const storage of [null, {}, denied]) {
    assert.equal(loadDraft(key, fingerprint, storage).status, 'unavailable')
    assert.equal(saveDraft(key, fingerprint, emptyResults(), storage), false)
    assert.equal(clearDraft(key, storage), false)
  }
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw Error('synthetic getter') } })
  try {
    assert.equal(loadDraft(key, fingerprint).status, 'unavailable')
    assert.equal(saveDraft(key, fingerprint, emptyResults()), false)
    assert.equal(clearDraft(key), false)
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor)
    else delete globalThis.localStorage
  }
})
