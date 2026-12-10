// Ordre 3695: lukker atleten appen midt i passet, skal tastede tal og et godkendt sæt, der ventede bag
// et sæt, som stadig blev gemt, stå i felterne igen, når passet åbnes. Kladden ryddes, når sættet er gemt.
// Kun syntetiske data og et lager i hukommelsen.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createSessionController } from './sessionModel.mjs'
import { quickSetFixture } from './sessionQuickSetFixture.mjs'

function memoryStorage() {
  const data = new Map()
  return { data, getItem: k => data.has(k) ? data.get(k) : null,
    setItem: (k, v) => { data.set(k, String(v)) }, removeItem: k => { data.delete(k) } }
}
// Genmontering: ny controller og tomme felter i værten (AthleteViews logInputs lever kun i hukommelsen).
function mount(storage, flags = {}, prep = () => {}) {
  const f = quickSetFixture()
  Object.assign(f.p, { storage }, flags)
  prep(f.p)
  const c = createSessionController(() => f.p)
  c.start()
  const approve = values => { const s = c.state(); return c.approve(s.key, values || s.input, s.selection.stamp) }
  return { f, c, approve }
}

test('tastet vægt og gentagelser står der stadig efter genmontering', () => {
  const storage = memoryStorage()
  const a = mount(storage), s = a.c.state()
  a.c.edit(s.key, 'weight', '82.5', s.selection.stamp)
  a.c.edit(s.key, 'reps', '4', s.selection.stamp)
  a.c.dispose()
  const b = mount(storage)
  assert.equal(b.c.state().key, 'quick-a_1')
  assert.equal(b.c.state().input.weight, '82.5')
  assert.equal(b.c.state().input.reps, '4')
})

test('et godkendt sæt, der ventede bag et sæt under gemning, har sine tal efter genmontering', async () => {
  const storage = memoryStorage()
  const a = mount(storage)
  a.f.p.onLogSet = () => new Promise(() => {})
  void a.approve()
  void a.approve({ weight: '85', reps: '3', rpe: '9' })
  assert.equal(a.c.state().key, 'quick-a_3')
  a.c.dispose()
  // Sæt 1 nåede serveren (eller køen); sæt 2 lå kun i hukommelsen.
  const b = mount(storage, { exerciseLogs: [{ athlete_id: 'quick-athlete', exercise_id: 'quick-a', set_number: 1, weight: 80, reps_completed: 5 }] })
  const s = b.c.state()
  assert.equal(s.key, 'quick-a_2')
  assert.equal(s.input.weight, '85'); assert.equal(s.input.reps, '3'); assert.equal(s.input.rpe, '9')
  // Kladden sender intet selv.
  assert.equal(b.f.calls.length, 0)
})

test('gemt sæt rydder kladden, så næste åbning viser forslaget', async () => {
  const storage = memoryStorage()
  const a = mount(storage), s = a.c.state()
  a.c.edit(s.key, 'weight', '90', s.selection.stamp)
  assert.equal(await a.approve(), true)
  assert.equal(storage.data.size, 0)
  const b = mount(storage)
  assert.equal(b.c.state().key, 'quick-a_1')
  assert.equal(b.c.state().input.weight, 80)
})

test('et sæt, der allerede ligger i køen, ryddes også af kladden', () => {
  const storage = memoryStorage()
  const a = mount(storage), s = a.c.state()
  a.c.edit(s.key, 'weight', '77', s.selection.stamp)
  const b = mount(storage, { pendingSyncKeys: ['quick-a_1'],
    exerciseLogs: [{ athlete_id: 'quick-athlete', exercise_id: 'quick-a', set_number: 1, weight: 75, reps_completed: 5 }] })
  assert.equal(b.c.state().phase, 'queued')
  assert.equal(storage.data.size, 0)
})

test('anden atlet og coachens visning ser ingen kladde, og visningen skriver ingen', () => {
  const storage = memoryStorage()
  const a = mount(storage), s = a.c.state()
  a.c.edit(s.key, 'weight', '82.5', s.selection.stamp)
  const kept = [...storage.data.entries()]
  const other = mount(storage, { athleteId: 'quick-other' }, p => { p.currentWeek.athlete_id = 'quick-other' })
  assert.equal(other.c.state().key, 'quick-a_1')
  assert.notEqual(other.c.state().input.weight, '82.5')
  const preview = mount(storage, { readOnly: true })
  assert.equal(preview.c.state().input.weight, 80)
  assert.deepEqual([...storage.data.entries()], kept)
})

test('uden lager eller med et lager, der kaster, virker passet som før', async () => {
  const broken = { getItem() { throw new Error('nej') }, setItem() { throw new Error('nej') }, removeItem() { throw new Error('nej') } }
  for (const storage of [null, broken]) {
    const a = mount(storage), s = a.c.state()
    a.c.edit(s.key, 'weight', '82.5', s.selection.stamp)
    assert.equal(a.c.state().input.weight, '82.5')
    assert.equal(await a.approve(), true)
  }
})
