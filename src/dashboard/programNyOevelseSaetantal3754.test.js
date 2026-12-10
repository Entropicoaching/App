import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// Ordre 3754: ny oevelse (addExercise) bruger samme saetregel som 3731. "abc" og "0" giver en dansk
// linje og ingen skrivning; tomt felt gemmer null. Kun databasegraensen erstattes.
const key = Symbol.for('PROGRAM-NY-OEVELSE-3754.database')
const guard = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '../supabase' || specifier === '../supabase.js') return {
      url: 'data:text/javascript,export const supabase = { from(table) { return globalThis[Symbol.for("PROGRAM-NY-OEVELSE-3754.database")].from(table) } }; export const withRetry = fn => fn()',
      shortCircuit: true,
    }
    if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + '.js', context)
    return nextResolve(specifier, context)
  },
})
let lavProgramHandlinger
try { ;({ lavProgramHandlinger } = await import('./programHandlinger.js')) } finally { guard.deregister() }

function setup(sets) {
  const calls = [], state = {}, refresh = [], flashes = []
  globalThis[key] = {
    from(table) {
      const call = { table }
      calls.push(call)
      const query = {
        insert(value) { call.op = 'insert'; call.value = value; return query },
        then(resolve, reject) { return Promise.resolve({ data: null, error: null }).then(resolve, reject) },
      }
      return query
    },
  }
  const setter = name => value => { (state[name] ??= []).push(value) }
  const h = lavProgramHandlinger({
    setAddingExercise: setter('AddingExercise'), setExerciseForm: setter('ExerciseForm'),
    weeks: [{ id: 'u1', week_number: 3, sessions: [{ id: 's1', exercises: [] }] }], athleteLogs: [], exerciseLibrary: [],
    athletes: [{ id: 'a' }], selectedAthlete: { id: 'a' }, calendarWeeks: {}, blockPlan: [],
    exerciseForm: { name: 'Squat', sets, reps: '5', intensity: '8', intensityPrefix: 'RPE', note: '' },
    fetchWeeks: id => { refresh.push(id) }, fetchCalendarWeeks: async () => {}, fetchAthleteWeekSummaries: () => {},
    showFlash: (msg, type) => { flashes.push({ msg, type }) }, programCopyEnabled: true, setWeeks: () => {},
  })
  return { h, calls, state, refresh, flashes }
}

for (const [indtastet, navn] of [['abc', 'bogstaver'], ['0', 'nul'], ['3x', 'tal med tekst'], ['-2', 'negativt'], ['2.5', 'decimaltal']]) {
  test(`3754 ny oevelse med saet ${navn} ("${indtastet}"): dansk linje, ingen skrivning, formularen staar aaben`, async () => {
    const f = setup(indtastet)
    assert.equal(await f.h.addExercise('s1'), false)
    assert.equal(f.calls.length, 0)
    assert.equal(f.flashes.length, 1)
    assert.equal(f.flashes[0].type, 'error')
    assert.match(f.flashes[0].msg, /Sæt skal være et helt tal over 0/)
    assert.deepEqual(f.refresh, [])
    assert.equal(f.state.AddingExercise, undefined)
    assert.equal(f.state.ExerciseForm, undefined)
  })
}

test('3754 ny oevelse med saet "4" gemmer 4', async () => {
  const f = setup('4')
  assert.equal(await f.h.addExercise('s1'), true)
  assert.equal(f.calls[0].value.sets, 4)
})

test('3754 ny oevelse med tomt saetfelt gemmer null som foer', async () => {
  const f = setup('')
  assert.equal(await f.h.addExercise('s1'), true)
  assert.equal(f.calls[0].value.sets, null)
})
