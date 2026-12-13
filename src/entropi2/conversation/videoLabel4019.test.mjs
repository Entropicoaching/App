import test from 'node:test'
import assert from 'node:assert/strict'
import { videoLabel, videoLabels } from './conversationModel.mjs'

const a = { id: 'v1', lift: 'squat', created_at: '2026-12-13T06:52:00Z', load_kg: 80, reps_count: 3 }
const b = { id: 'v2', lift: 'squat', created_at: '2026-12-13T09:15:00Z', load_kg: 100, reps_count: 2 }

test('to klip samme dag får forskellige tekster med klokkeslæt og kg', () => {
  assert.equal(videoLabel(a), 'Squat · 13. dec. kl. 07.52 · 80 kg × 3')
  assert.equal(videoLabel(b), 'Squat · 13. dec. kl. 10.15 · 100 kg × 2')
  assert.notEqual(videoLabels([a, b])[0], videoLabels([a, b])[1])
})

test('ens tekst får (2) og (3); mangler kg og reps udelades de', () => {
  const base = videoLabel(a)
  assert.deepEqual(videoLabels([a, { ...a, id: 'v3' }, { ...a, id: 'v4' }]), [base, `${base} (2)`, `${base} (3)`])
  assert.equal(videoLabel({ lift: 'bench', created_at: '2026-12-13T06:52:00Z' }), 'Bænkpres · 13. dec. kl. 07.52')
  assert.equal(videoLabel({ lift: 'deadlift', created_at: '2026-12-13T06:52:00Z', load_kg: 142.5 }), 'Dødløft · 13. dec. kl. 07.52 · 142,5 kg')
  assert.equal(videoLabel({ lift: 'squat' }), 'Squat-video')
  assert.deepEqual(videoLabels(undefined), [])
})
