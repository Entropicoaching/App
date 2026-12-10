// Ordre 3814 (fund C i plan 3807): et parkeret sæt på en øvelse, der stadig findes,
// spærrede Godkend og Spring over for altid. Dhurvas valg: parkeret vises og behandles
// som en skrivefejl, med samme "Prøv igen", og en ny godkendelse frigiver pladsen.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createSessionController } from './sessionModel.mjs'
import { quickSetFixture } from './sessionQuickSetFixture.mjs'
import { saveOfflineSet, parkOfflineSet, loadParkedSets, loadOfflineSets } from '../../offlineSetQueue.js'

function setup() {
  const f = quickSetFixture(), skips = []
  f.p.onSkipSet = (id, setNumber, ...rest) => {
    skips.push([id, setNumber, ...rest]); f.p.parkedSets = []
    f.p.exerciseLogs.push({ athlete_id: f.p.athleteId, exercise_id: id, set_number: setNumber, skipped: true, weight: 0, reps_completed: 0 })
  }
  const c = createSessionController(() => f.p); c.start()
  return { ...f, c, skips }
}
const parkFirst = f => { f.p.parkedSets = [{ exerciseId: f.exercise.id, setNumber: 1, reason: 'PGRST002' }] }

test('parkeret sæt på en øvelse, der findes, vises som fejl og kan godkendes igen', async () => {
  const f = setup(); parkFirst(f)
  const s = f.c.state()
  assert.equal(s.key, `${f.exercise.id}_1`)
  assert.equal(s.phase, 'error')
  assert.equal(s.skip.canSet, true)
  // Værten frigiver parkeringen, når det nye sæt er gemt (saveOfflineSet).
  const save = f.p.onLogSet
  f.p.onLogSet = (...args) => { f.p.parkedSets = []; return save(...args) }
  assert.equal(await f.c.approve(s.key, s.input, s.selection.stamp), true)
  assert.equal(f.calls.length, 1)
  assert.equal(f.c.state().key, `${f.exercise.id}_2`)
  f.c.dispose()
})

test('parkeret sæt kan springes over', async () => {
  const f = setup(); parkFirst(f)
  const s = f.c.state()
  assert.equal(await f.c.skipSet(s.key, s.selection.stamp), true)
  assert.equal(f.skips.length, 1)
  f.c.dispose()
})

test('et svar "parked" fra gem ender i fejl, og Godkend virker igen', async () => {
  const f = setup()
  f.p.onLogSet = () => ({ phase: 'parked' })
  const s = f.c.state()
  assert.equal(await f.c.approve(s.key, s.input, s.selection.stamp), false)
  assert.equal(f.c.state().phase, 'error')
  f.p.onLogSet = () => { f.p.exerciseLogs.push({ athlete_id: f.p.athleteId, exercise_id: f.exercise.id, set_number: 1, weight: 80, reps_completed: 5 }); return { phase: 'saved' } }
  assert.equal(await f.c.approve(s.key, s.input, s.selection.stamp), true)
  f.c.dispose()
})

test('en ny skrivning på samme plads frigiver den parkerede post', () => {
  const map = new Map()
  const storage = { getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: k => map.delete(k) }
  const entry = { exerciseId: 'x', setNumber: 1, payload: { weight: 50, reps_completed: 5 }, clientId: 'c1' }
  assert.equal(saveOfflineSet('a', 'x_1', entry, storage), true)
  assert.equal(parkOfflineSet('a', 'x_1', entry, 'PGRST002', storage), true)
  parkOfflineSet('a', 'x_2', { ...entry, setNumber: 2 }, 'PGRST002', storage)
  assert.deepEqual(Object.keys(loadParkedSets('a', storage)).sort(), ['x_1', 'x_2'])
  assert.equal(saveOfflineSet('a', 'x_1', { ...entry, payload: { weight: 52.5, reps_completed: 5 } }, storage), true)
  assert.deepEqual(Object.keys(loadParkedSets('a', storage)), ['x_2'])
  assert.deepEqual(Object.keys(loadOfflineSets('a', storage)), ['x_1'])
})

test('et spring, der parkeres, venter ikke for evigt: fejl, og Spring over virker igen', async () => {
  const f = setup()
  f.p.onSkipSet = (id, setNumber) => { f.skips.push([id, setNumber]); f.p.parkedSets = [{ exerciseId: id, setNumber }] }
  const s = f.c.state()
  assert.equal(await f.c.skipSet(s.key, s.selection.stamp), false)
  const efter = f.c.state()
  assert.equal(efter.skip.busy, false)
  assert.equal(efter.skip.message, '')
  assert.equal(efter.phase, 'error')
  assert.equal(efter.skip.canSet, true)
  f.p.parkedSets = []
  assert.equal(f.c.state().skip.busy, false)
  f.c.dispose()
})
