import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h, act } from 'react'
import { createRoot } from 'react-dom/client'
import { saveSessionSet } from './sessionSetSave.mjs'
import { removedExerciseNotice } from './removedExerciseNotice.mjs'
import { loadOfflineSets, loadParkedSets } from '../../offlineSetQueue.js'
import HomeSession from '../home/HomeSession.mjs'
import { sessionRecordFixture } from './sessionRecordFixture.mjs'
import { sessionReactDocument } from './sessionQuickSetReactDom.mjs'

// Ordre 3709: et sæt i offlinekøen for en øvelse, coachen har slettet (23503), forsvandt stille.
// Det blev talt som en almindelig afvisning, lå som "venter på net", og et parkeret sæt for en
// øvelse uden for programmet vises ingen steder i passet. Nu parkeres det straks, og Hjem viser tallene.
const LINE = '1 sæt kunne ikke gemmes, øvelsen er fjernet af coachen.'

function storage() {
  const values = new Map()
  return { values, getItem: k => values.get(k) ?? null, setItem(k, v) { values.set(k, v) } }
}

test('ordre 3709: 23503 parkerer sættet straks med tallene, ikke som venter på net', async () => {
  const store = storage()
  const result = await saveSessionSet({ athleteId: 'synthetic-a', exerciseId: 'synthetic-slettet', setNumber: 2,
    exerciseName: 'Syntetisk løft', payload: { weight: 82.5, reps_completed: 5, logged_at: '2026-12-08T10:00:00Z' },
    storage: store, offline: () => false, confirm: () => assert.fail('intet sæt er gemt'),
    send: () => ({ error: { code: '23503', message: 'violates foreign key constraint' } }) })
  assert.equal(result.phase, 'parked')
  assert.deepEqual(loadOfflineSets('synthetic-a', store), {})
  const parked = Object.values(loadParkedSets('synthetic-a', store))
  assert.equal(parked.length, 1)
  assert.equal(parked[0].reason, '23503')
  assert.equal(parked[0].payload.weight, 82.5)
  assert.equal(removedExerciseNotice(parked),
    `${LINE} Giv tallene til din coach: Syntetisk løft sæt 2: 82,5 kg × 5`)
})

test('ordre 3709: kun 23503 giver linjen; andre afvisninger og tom liste giver ingen', () => {
  assert.equal(removedExerciseNotice([]), null)
  assert.equal(removedExerciseNotice(undefined), null)
  assert.equal(removedExerciseNotice([{ exerciseId: 'x', setNumber: 1, reason: '42501', payload: { weight: 1, reps_completed: 1 } }]), null)
})

async function render(t, extra) {
  const f = sessionRecordFixture(t), doc = sessionReactDocument(), host = doc.createElement('div')
  doc.body.append(host)
  const replacements = { window: doc.defaultView, IS_REACT_ACT_ENVIRONMENT: true,
    setTimeout: f.clock.setTimeout, clearTimeout: f.clock.clearTimeout, setInterval() { return 1 }, clearInterval() {} }
  const originals = Object.fromEntries(Object.keys(replacements).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]))
  for (const [key, value] of Object.entries(replacements)) Object.defineProperty(globalThis, key, { configurable: true, value })
  const root = createRoot(host)
  t.after(async () => {
    await act(async () => root.unmount())
    for (const [key, value] of Object.entries(originals)) {
      if (value) Object.defineProperty(globalThis, key, value); else delete globalThis[key]
    }
  })
  await act(async () => {
    root.render(h(HomeSession, { ...f.p, readHomeRecordHistory: async () => ({ status: 'ready', complete: true, athleteId: f.p.athlete.id, rows: [] }),
      readHomeRpeLastTime: async () => false, readCoachWarmupTemplates: async () => ({ templates: [], failed: false }), ...extra }))
    await new Promise(resolve => setImmediate(resolve))
  })
  return host
}

const slettet = { exerciseId: 'synthetic-findes-ikke', setNumber: 1, exerciseName: 'Syntetisk løft', reason: '23503',
  clientId: 'synthetic-c', payload: { weight: 60, reps_completed: 8 } }

test('ordre 3709: Hjem viser atleten linjen med tallene for et parkeret sæt fra en slettet øvelse', async t => {
  const host = await render(t, { parkedSets: [slettet] })
  assert.ok(host.textContent.includes(LINE), host.textContent.slice(0, 300))
  assert.ok(host.textContent.includes('Syntetisk løft sæt 1: 60 kg × 8'))
})

test('ordre 3709: coachens skrivebeskyttede forhåndsvisning viser ingen linje', async t => {
  assert.ok(!(await render(t, { parkedSets: [slettet], readOnly: true })).textContent.includes(LINE))
})

test('ordre 3709: uden parkerede sæt viser Hjem ingen linje', async t => {
  assert.ok(!(await render(t, { parkedSets: [] })).textContent.includes(LINE))
})
