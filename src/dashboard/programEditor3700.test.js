import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// Ordre 3700: coachens programeditor. Dobbelttryk paa Tilfoej giver kun een oevelse,
// og "Saet datoer" siger ikke, at ugerne fik en dato, naar skrivningen fejler.
// Kun databasegraensen erstattes; syntetiske data.
const key = Symbol.for('PROGRAMEDITOR-3700.database')
const guard = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '../supabase' || specifier === '../supabase.js') return {
      url: 'data:text/javascript,export const supabase = { from(table) { return globalThis[Symbol.for("PROGRAMEDITOR-3700.database")].from(table) } }; export const withRetry = fn => fn()',
      shortCircuit: true,
    }
    if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + '.js', context)
    return nextResolve(specifier, context)
  },
})
let lavProgramHandlinger
try { ;({ lavProgramHandlinger } = await import('./programHandlinger.js')) } finally { guard.deregister() }

// Svaret kommer foerst, naar testen slipper det, ligesom paa en langsom telefon.
function setup({ failTables = [], hold = false } = {}) {
  const calls = [], refresh = [], flashes = [], dateFill = [], venter = []
  globalThis[key] = {
    from(table) {
      const fejl = failTables.includes(table) ? { message: 'skrivning afvist' } : null
      const svar = () => {
        const p = Promise.resolve({ data: null, error: fejl })
        if (!hold) return p
        return new Promise(resolve => venter.push(() => resolve(p)))
      }
      const query = {
        insert(value) { calls.push({ table, op: 'insert', value }); return query },
        update(value) { calls.push({ table, op: 'update', value }); return query },
        eq() { return query },
        then(resolve, reject) { return svar().then(resolve, reject) },
      }
      return query
    },
  }
  const args = {
    weeks: [
      { id: 'u1', week_number: 1, start_date: '2026-12-07', sessions: [{ id: 's1', exercises: [{ id: 'e1', exercise_order: 0 }] }] },
      { id: 'u2', week_number: 2, start_date: null, sessions: [] },
    ],
    exerciseForm: { name: 'Squat', sets: '3', reps: '5', intensity: '8', intensityPrefix: 'RPE', note: '' },
    selectedAthlete: { id: 'a' }, athletes: [{ id: 'a' }], athleteLogs: [], calendarWeeks: {}, blockPlan: [], exerciseLibrary: [],
    weekDateFill: { rows: [{ id: 'u2', week_number: 2, start_date: '2026-12-14' }], saving: false },
    setWeekDateFill: value => { dateFill.push(value) },
    setAddingExercise: () => {}, setExerciseForm: () => {},
    fetchWeeks: id => { refresh.push(id) }, fetchCalendarWeeks: async () => {}, fetchAthleteWeekSummaries: () => {},
    showFlash: (msg, type) => { flashes.push({ msg, type }) }, programCopyEnabled: false, setWeeks: () => {},
  }
  return { h: lavProgramHandlinger(args), make: () => lavProgramHandlinger(args), calls, refresh, flashes, dateFill, venter }
}

const inserts = f => f.calls.filter(c => c.table === 'exercises' && c.op === 'insert')
const slip = async f => { while (f.venter.length) { f.venter.shift()(); await new Promise(r => setTimeout(r, 0)) } }

test('3700 tilfoej oevelse: dobbelttryk foer svaret giver kun een oevelse', async () => {
  const f = setup({ hold: true })
  // Hvert render laver nye handlere; det andet tryk kommer fra et nyt render.
  const foerste = f.h.addExercise('s1')
  const andet = f.make().addExercise('s1')
  await new Promise(r => setTimeout(r, 0))
  await slip(f)
  const svar = await Promise.all([foerste, andet])
  assert.equal(inserts(f).length, 1)
  assert.equal(inserts(f)[0].value.exercise_order, 1)
  assert.deepEqual(svar, [true, false])
})

test('3700 tilfoej oevelse: efter svaret kan naeste oevelse tilfoejes', async () => {
  const f = setup()
  assert.equal(await f.h.addExercise('s1', { next: true }), true)
  assert.equal(await f.h.addExercise('s1', { next: true }), true)
  assert.equal(inserts(f).length, 2)
})

test('3700 tilfoej oevelse: spaerren slippes ogsaa efter fejl', async () => {
  const f = setup({ failTables: ['exercises'] })
  assert.equal(await f.h.addExercise('s1'), false)
  assert.equal(f.flashes.at(-1).type, 'error')
  assert.equal(await f.h.addExercise('s1'), false)
  assert.equal(inserts(f).length, 2)
})

test('3700 saet datoer: fejl vises som fejl, ikke som succes', async () => {
  const f = setup({ failTables: ['weeks'] })
  await f.h.applyWeekDateFill()
  assert.equal(f.flashes.length, 1)
  assert.equal(f.flashes[0].type, 'error')
  assert.match(f.flashes[0].msg, /skrivning afvist/)
  assert.deepEqual(f.refresh, ['a'])
})

test('3700 saet datoer: virker som foer, naar alt lykkes', async () => {
  const f = setup()
  await f.h.applyWeekDateFill()
  assert.deepEqual(f.flashes, [{ msg: '1 uge fik en dato', type: 'success' }])
  assert.equal(f.dateFill.at(-1), null)
  assert.deepEqual(f.refresh, ['a'])
})
