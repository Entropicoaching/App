import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import { toggleWarmupName, isWarmupExercise } from './entropi2/session/opvarmning/opvarmningBlok.mjs'

// Ordre 4162: coachen markerer en oevelse som opvarmning med eet tryk i oevelsesraekken.
// Markeringen er "Opvarmning: " foran navnet og gemmes ad samme vej som 2904 (updateExercise med et objekt).
const key = Symbol.for('PROGRAM-OPVARMNING-4162.database')
const guard = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '../supabase' || specifier === '../supabase.js') return {
      url: 'data:text/javascript,export const supabase = { from(table) { return globalThis[Symbol.for("PROGRAM-OPVARMNING-4162.database")].from(table) } }; export const withRetry = fn => fn()',
      shortCircuit: true,
    }
    if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + '.js', context)
    return nextResolve(specifier, context)
  },
})
let lavProgramHandlinger
try { ;({ lavProgramHandlinger } = await import('./dashboard/programHandlinger.js')) } finally { guard.deregister() }

function setup(failing) {
  const calls = [], state = {}, refresh = [], flashes = []
  globalThis[key] = {
    from(table) {
      const call = { table, ids: [] }
      calls.push(call)
      const query = {
        update(value) { call.op = 'update'; call.value = value; return query },
        eq(kolonne, id) { call.ids.push([kolonne, id]); return query },
        then(resolve, reject) {
          return Promise.resolve({ data: null, error: failing ? { message: 'skrivning afvist' } : null }).then(resolve, reject)
        },
      }
      return query
    },
  }
  const setter = name => value => { (state[name] ??= []).push(value) }
  const ex = { id: 'e1', name: 'Squat', sets: 4, reps: '4-6', intensity: 'RPE 8', note: 'dyb' }
  const args = {
    setEditingExercise: setter('EditingExercise'), setExerciseForm: setter('ExerciseForm'),
    weeks: [{ id: 'u1', week_number: 3, sessions: [{ id: 's1', exercises: [ex] }] }], athleteLogs: [], exerciseLibrary: [],
    athletes: [{ id: 'a' }], selectedAthlete: { id: 'a' }, calendarWeeks: {}, blockPlan: [],
    exerciseForm: { name: 'Anden', sets: '9', reps: '9', intensity: '1', intensityPrefix: 'RPE', note: 'x' },
    fetchWeeks: id => { refresh.push(id) }, fetchCalendarWeeks: async () => {}, fetchAthleteWeekSummaries: () => {},
    showFlash: (msg, type) => { flashes.push({ msg, type }) }, programCopyEnabled: true, setWeeks: () => {},
  }
  return { h: lavProgramHandlinger(args), calls, state, refresh, flashes }
}

test('4162 eet tryk markerer Squat som opvarmning og et tryk mere fjerner det; kun navnet aendres', async () => {
  const f = setup(false)
  assert.equal(await f.h.updateExercise('e1', { name: toggleWarmupName('Squat') }), true)
  assert.deepEqual(f.calls[0].value, { name: 'Opvarmning: Squat', sets: 4, reps: '4-6', intensity: 'RPE 8', note: 'dyb' })
  assert.equal(isWarmupExercise(f.calls[0].value), true)
  assert.equal(toggleWarmupName(f.calls[0].value.name), 'Squat')
})

const jsx = readFileSync(new URL('./dashboard/ProgramTab.jsx', import.meta.url), 'utf8')
test('4162 oevelsesraekken har knappen Opvarmning med aria-pressed og samme gemmevej', () => {
  assert.match(jsx, /data-opvarmning-marker=\{ex\.id\} aria-pressed=\{isWarmupExercise\(ex\)\}/)
  assert.match(jsx, /onClick=\{\(\) => enGang\('oevelse', \(\) => updateExercise\(ex\.id, \{ name: toggleWarmupName\(ex\.name\) \}\)\)\}/)
})
