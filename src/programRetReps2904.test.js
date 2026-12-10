import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'

// Ordre 2904: reps og saet rettes direkte i oevelsesraekken med samme handling og samme kolonner som formularen.
// Kun databasegraensen erstattes; alle kald holdes i hukommelsen.
const key = Symbol.for('PROGRAM-RET-REPS-2904.database')
const guard = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '../supabase' || specifier === '../supabase.js') return {
      url: 'data:text/javascript,export const supabase = { from(table) { return globalThis[Symbol.for("PROGRAM-RET-REPS-2904.database")].from(table) } }; export const withRetry = fn => fn()',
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

test('2904 ret reps: samme raekke og samme fem kolonner som formularen, kun reps aendret', async () => {
  const f = setup(false)
  assert.equal(await f.h.updateExercise('e1', { reps: '4-5' }), true)
  assert.equal(f.calls.length, 1)
  assert.equal(f.calls[0].table, 'exercises')
  assert.deepEqual(f.calls[0].ids, [['id', 'e1']])
  assert.deepEqual(f.calls[0].value, { name: 'Squat', sets: 4, reps: '4-5', intensity: 'RPE 8', note: 'dyb' })
  assert.deepEqual(f.refresh, ['a'])
  assert.equal(f.state.EditingExercise, undefined, 'formularen roeres ikke')
  assert.equal(f.flashes.length, 0)
})

test('2904 ret saet: kun sets aendret; tomt gemmes ikke (3477)', async () => {
  const f = setup(false)
  await f.h.updateExercise('e1', { sets: '5' })
  assert.deepEqual(f.calls[0].value, { name: 'Squat', sets: 5, reps: '4-6', intensity: 'RPE 8', note: 'dyb' })
  const g = setup(false)
  assert.equal(await g.h.updateExercise('e1', { sets: '' }), true)
  assert.equal(g.calls.length, 0)
})

test('2904 ret reps: fejl vises som i formularen, intet opdateres, svaret er false', async () => {
  const f = setup(true)
  assert.equal(await f.h.updateExercise('e1', { reps: '4-5' }), false)
  assert.equal(f.flashes.length, 1)
  assert.equal(f.flashes[0].type, 'error')
  assert.match(f.flashes[0].msg, /skrivning afvist/)
  assert.deepEqual(f.refresh, [])
})

test('2904 ukendt oevelse: intet gemmes', async () => {
  const f = setup(false)
  assert.equal(await f.h.updateExercise('findes-ikke', { reps: '5' }), false)
  assert.equal(f.calls.length, 0)
})

test('2904 formularen gemmer stadig som foer og lukker sig', async () => {
  const f = setup(false)
  await f.h.updateExercise('e1')
  assert.deepEqual(f.calls[0].value, { name: 'Anden', sets: 9, reps: '9', intensity: f.calls[0].value.intensity, note: 'x' })
  assert.ok(f.state.EditingExercise)
  assert.deepEqual(f.refresh, ['a'])
})

const jsx = readFileSync(new URL('./dashboard/ProgramTab.jsx', import.meta.url), 'utf8')
test('2904 oevelsesraekken har tryk-paa-tallet, Rediger-formularen staar, felt mindst 44 px paa mobil', () => {
  assert.match(jsx, /felt="sets"[^>]*onGem=\{d => updateExercise\(ex\.id, d\)\}/)
  assert.match(jsx, /felt="reps"[^>]*onGem=\{d => updateExercise\(ex\.id, d\)\}/)
  assert.match(jsx, /aria-label=\{`Rediger \$\{ex\.name\}`\}/)
  const i = jsx.indexOf('function TalFelt')
  const blok = jsx.slice(i, jsx.indexOf('export default function ProgramTab'))
  assert.match(blok, /e\.key === 'Enter'/)
  assert.match(blok, /e\.key === 'Escape'/)
  assert.match(blok, /onBlur=/)
  assert.equal((blok.match(/minHeight: 44/g) || []).length >= 2, true)
  assert.ok(blok.indexOf('if (ok) setAaben(false)') > blok.indexOf('await onGem('), 'feltet lukkes foerst efter et lykket svar')
})
