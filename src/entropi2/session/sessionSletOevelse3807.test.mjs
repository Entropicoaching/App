import test from 'node:test'
import assert from 'node:assert/strict'
import { saveSessionSet } from './sessionSetSave.mjs'
import { loadOfflineSets, loadParkedSets } from '../../offlineSetQueue.js'

// Ordre 3807: coachen sletter en øvelse, mens atleten har passet åbent. Serveren svarer 23503
// (fremmednøgle). Den ældre kø parkerer straks (saetSkrivning.js isPermanentSetError); Entropi 2
// talte det som en forbigående afvisning, så sættet stod forrest som "venter" i fem runder og
// holdt alle senere sæt i passet tilbage (sessionSetSave.mjs head-vagten).
function fixture(send) {
  const values = new Map()
  const storage = { getItem: k => values.get(k) ?? null, setItem: (k, v) => { values.set(k, v) } }
  const confirmed = []
  const base = { athleteId: 'synthetic-a', storage, offline: () => false, confirm: row => confirmed.push(row), send }
  return { base, storage, confirmed }
}

test('23503 for en slettet øvelse parkerer sættet straks og blokerer ikke næste sæt', async () => {
  const sent = []
  const f = fixture((key, exerciseId, setNumber, payload, realId, clientId) => {
    sent.push(key)
    if (exerciseId === 'slettet') return Promise.resolve({ data: null, error: { code: '23503', message: 'violates foreign key constraint' } })
    return Promise.resolve({ data: { id: clientId }, error: null })
  })
  const payload = { weight: 60, reps_completed: 5, logged_at: '2026-12-10T10:00:00Z' }
  const first = await saveSessionSet({ ...f.base, exerciseId: 'slettet', setNumber: 1, payload, exerciseName: 'Syntetisk øvelse' })
  assert.equal(first.phase, 'parked')
  assert.deepEqual(loadOfflineSets('synthetic-a', f.storage), {}, 'køen er tom, intet står forrest')
  const parked = loadParkedSets('synthetic-a', f.storage).slettet_1
  assert.equal(parked.reason, '23503')
  assert.equal(parked.payload.weight, 60, 'tallene bevares til coachen')
  assert.equal(parked.exerciseName, 'Syntetisk øvelse')
  const next = await saveSessionSet({ ...f.base, exerciseId: 'findes', setNumber: 1, payload: { ...payload, logged_at: '2026-12-10T10:05:00Z' } })
  assert.equal(next.phase, 'saved', 'næste øvelse gemmes direkte')
  assert.deepEqual(sent, ['slettet_1', 'findes_1'])
  assert.equal(f.confirmed.length, 1)
})
