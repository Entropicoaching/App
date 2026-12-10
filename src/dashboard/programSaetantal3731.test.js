import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// Ordre 3731: direkte rettelse i oevelsesraekken sender kun det rettede felt, og et ugyldigt
// saetantal ("abc", "0", "3x") giver en dansk linje og ingen skrivning. Kun databasegraensen erstattes.
const key = Symbol.for('PROGRAM-SAETANTAL-3731.database')
const guard = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '../supabase' || specifier === '../supabase.js') return {
      url: 'data:text/javascript,export const supabase = { from(table) { return globalThis[Symbol.for("PROGRAM-SAETANTAL-3731.database")].from(table) } }; export const withRetry = fn => fn()',
      shortCircuit: true,
    }
    if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + '.js', context)
    return nextResolve(specifier, context)
  },
})
let lavProgramHandlinger
try { ;({ lavProgramHandlinger } = await import('./programHandlinger.js')) } finally { guard.deregister() }

function setup({ exerciseForm } = {}) {
  const calls = [], state = {}, refresh = [], flashes = []
  globalThis[key] = {
    from(table) {
      const call = { table, ids: [] }
      calls.push(call)
      const query = {
        update(value) { call.op = 'update'; call.value = value; return query },
        eq(kolonne, id) { call.ids.push([kolonne, id]); return query },
        then(resolve, reject) { return Promise.resolve({ data: null, error: null }).then(resolve, reject) },
      }
      return query
    },
  }
  const setter = name => value => { (state[name] ??= []).push(value) }
  const ex = { id: 'e1', name: 'Squat', sets: 4, reps: '4-6', intensity: 'RPE 8', note: 'dyb' }
  const h = lavProgramHandlinger({
    setEditingExercise: setter('EditingExercise'), setExerciseForm: setter('ExerciseForm'),
    weeks: [{ id: 'u1', week_number: 3, sessions: [{ id: 's1', exercises: [ex] }] }], athleteLogs: [], exerciseLibrary: [],
    athletes: [{ id: 'a' }], selectedAthlete: { id: 'a' }, calendarWeeks: {}, blockPlan: [],
    exerciseForm: exerciseForm || { name: 'Squat', sets: '4', reps: '4-6', intensity: '8', intensityPrefix: 'RPE', note: 'dyb' },
    fetchWeeks: id => { refresh.push(id) }, fetchCalendarWeeks: async () => {}, fetchAthleteWeekSummaries: () => {},
    showFlash: (msg, type) => { flashes.push({ msg, type }) }, programCopyEnabled: true, setWeeks: () => {},
  })
  return { h, calls, state, refresh, flashes }
}

test('3731 ret saet direkte: kun sets sendes, ikke de gamle reps fra visningen', async () => {
  const f = setup()
  assert.equal(await f.h.updateExercise('e1', { sets: '5' }), true)
  assert.equal(f.calls.length, 1)
  assert.deepEqual(f.calls[0].ids, [['id', 'e1']])
  assert.deepEqual(f.calls[0].value, { sets: 5 })
})

test('3731 ret reps direkte lige efter saet: kun reps sendes, saet skrives ikke tilbage', async () => {
  const f = setup()
  await f.h.updateExercise('e1', { sets: '5' })
  // Visningen er ikke hentet igen endnu (weeks har stadig sets 4).
  await f.h.updateExercise('e1', { reps: '3' })
  assert.deepEqual(f.calls[1].value, { reps: '3' })
  assert.equal('sets' in f.calls[1].value, false)
})

for (const [indtastet, navn] of [['abc', 'bogstaver'], ['0', 'nul'], ['3x', 'tal med tekst'], ['-2', 'negativt'], ['2.5', 'decimaltal']]) {
  test(`3731 direkte saet ${navn} ("${indtastet}"): dansk linje, ingen skrivning, feltet bliver aabent`, async () => {
    const f = setup()
    assert.equal(await f.h.updateExercise('e1', { sets: indtastet }), false)
    assert.equal(f.calls.length, 0)
    assert.equal(f.flashes.length, 1)
    assert.equal(f.flashes[0].type, 'error')
    assert.match(f.flashes[0].msg, /Sæt skal være et helt tal/)
    assert.deepEqual(f.refresh, [])
  })
}

test('3731 formularen med saet "abc": dansk linje, ingen skrivning, formularen staar aaben', async () => {
  const f = setup({ exerciseForm: { name: 'Squat', sets: 'abc', reps: '5', intensity: '8', intensityPrefix: 'RPE', note: '' } })
  assert.equal(await f.h.updateExercise('e1'), false)
  assert.equal(f.calls.length, 0)
  assert.match(f.flashes[0].msg, /Sæt skal være et helt tal/)
  assert.equal(f.state.EditingExercise, undefined)
})

test('3731 formularen med saet "0": ingen skrivning', async () => {
  const f = setup({ exerciseForm: { name: 'Squat', sets: '0', reps: '5', intensity: '8', intensityPrefix: 'RPE', note: '' } })
  assert.equal(await f.h.updateExercise('e1'), false)
  assert.equal(f.calls.length, 0)
})

test('3731 tomt saetantal rydder stadig feltet bevidst (null), " 6 " bliver 6', async () => {
  const f = setup()
  assert.equal(await f.h.updateExercise('e1', { sets: '' }), true)
  assert.deepEqual(f.calls[0].value, { sets: null })
  const g = setup({ exerciseForm: { name: 'Squat', sets: ' 6 ', reps: '5', intensity: '8', intensityPrefix: 'RPE', note: '' } })
  assert.equal(await g.h.updateExercise('e1'), true)
  assert.equal(g.calls[0].value.sets, 6)
})
