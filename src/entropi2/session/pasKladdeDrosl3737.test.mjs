// Ordre 3737: kladden skrev lageret ved hvert tastetryk, noter i kladden havde ingen prøve, og state() kunne skrive.
// Kun syntetiske data og et lager i hukommelsen med tæller.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createSessionController } from './sessionModel.mjs'
import { quickSetFixture } from './sessionQuickSetFixture.mjs'

function countingStorage(preset = {}) {
  const data = new Map(Object.entries(preset)), writes = []
  return { data, writes, getItem: k => data.has(k) ? data.get(k) : null,
    setItem: (k, v) => { writes.push(['set', k]);; data.set(k, String(v)) },
    removeItem: k => { writes.push(['remove', k]);; data.delete(k) } }
}
function mount(storage, flags = {}) {
  const f = quickSetFixture()
  Object.assign(f.p, { storage }, flags)
  const c = createSessionController(() => f.p)
  c.start()
  return { f, c }
}
const type = (a, name, value) => { const s = a.c.state(); a.c.edit(s.key, name, value, s.selection.stamp) }
const wait = ms => new Promise(r => setTimeout(r, ms))

test('noter i kladden overlever genindlæsning', () => {
  const storage = countingStorage()
  const a = mount(storage), s = a.c.state()
  assert.equal(a.c.editNote(s.key, { choice: 'Tungt', text: 'Let i bunden' }, s.selection.stamp), true)
  a.c.dispose()
  const b = mount(storage)
  assert.equal(b.c.state().key, s.key)
  assert.equal(b.c.state().input.note, 'Tungt: Let i bunden')
  assert.equal(b.c.state().note.text, 'Tungt: Let i bunden')
})

test('mange tastetryk giver færre skrivninger, og lukning taber intet', async () => {
  const storage = countingStorage()
  const a = mount(storage)
  for (let i = 1; i <= 12; i++) type(a, 'weight', String(80 + i))
  assert.ok(storage.writes.length <= 1, `skrivninger: ${storage.writes.length}`)
  a.c.dispose()
  assert.ok(storage.writes.length <= 2)
  const b = mount(storage)
  assert.equal(b.c.state().input.weight, '92')
})

test('pagehide skriver straks, og uden lukning skrives efter drosslingen', async () => {
  const storage = countingStorage()
  const handlers = {}
  const prev = globalThis.window
  globalThis.window = { addEventListener: (n, h) => { handlers[n] = h }, removeEventListener: () => {} }
  try {
    const a = mount(storage)
    type(a, 'reps', '6')
    assert.equal(storage.data.size, 0)
    handlers.pagehide?.()
    assert.equal(storage.data.size, 1)
    type(a, 'reps', '7')
    await wait(450)
    assert.ok(JSON.parse([...storage.data.values()][0]) && Object.values(JSON.parse([...storage.data.values()][0]))[0].reps === '7')
    a.c.dispose()
  } finally { if (prev === undefined) delete globalThis.window; else globalThis.window = prev }
})

test('state() skriver ikke, heller ikke når et sæt står som i køen', async () => {
  const storage = countingStorage()
  const a = mount(storage); type(a, 'weight', '77'); a.c.dispose()
  const before = storage.writes.length
  const b = mount(storage, { pendingSyncKeys: ['quick-a_1'],
    exerciseLogs: [{ athlete_id: 'quick-athlete', exercise_id: 'quick-a', set_number: 1, weight: 75, reps_completed: 5 }] })
  for (let i = 0; i < 5; i++) assert.equal(b.c.state().phase, 'queued')
  await wait(450)
  assert.equal(storage.writes.length, before)
  b.c.dispose()
})

test('state() efter dispose opretter ingen lyttere, og skift til visning lukker kladden', () => {
  const added = [], removed = []
  const prev = globalThis.window
  globalThis.window = { addEventListener: (n, h) => added.push(h), removeEventListener: (n, h) => removed.push(h) }
  try {
    const storage = countingStorage()
    const a = mount(storage)
    a.c.state()
    assert.equal(added.length, 1)
    a.c.dispose()
    a.c.state()
    assert.equal(added.length, 1)
    assert.equal(removed.length, 1)
    const b = mount(storage)
    b.c.state()
    assert.equal(added.length, 2)
    b.f.p.readOnly = true
    b.c.state()
    assert.equal(removed.length, 2)
  } finally { if (prev === undefined) delete globalThis.window; else globalThis.window = prev }
})
