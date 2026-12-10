import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// Ordre 3592: "Kopiér pas" maa aldrig efterlade et halvt pas eller lave to pas ved nyt forsoeg.
// Kun databasegraensen erstattes; syntetiske data i hukommelsen.
const key = Symbol.for('KOPIER-PAS-3592.database')
const guard = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '../supabase' || specifier === '../supabase.js') return {
      url: 'data:text/javascript,export const supabase = { from(table) { return globalThis[Symbol.for("KOPIER-PAS-3592.database")].from(table) } }; export const withRetry = fn => fn()',
      shortCircuit: true,
    }
    if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + '.js', context)
    return nextResolve(specifier, context)
  },
})
let lavProgramHandlinger
try { ;({ lavProgramHandlinger } = await import('./programHandlinger.js')) } finally { guard.deregister() }

// fejl: { exercises: antal fejlende indsaettelser, sletning: true hvis sletning af pas fejler }
function setup(fejl) {
  const db = { sessions: [], exercises: [] }
  const calls = [], flashes = [], state = {}
  let naesteId = 1
  globalThis[key] = {
    from(table) {
      let op = null, value = null, id = null
      const svar = () => {
        if (op === 'insert' && table === 'sessions') {
          const row = { ...value, id: `nyt-pas-${naesteId++}` }
          db.sessions.push(row)
          return { data: row, error: null }
        }
        if (op === 'insert' && table === 'exercises') {
          if (fejl.exercises > 0) { fejl.exercises--; return { data: null, error: { message: 'forbindelsen faldt ud' } } }
          db.exercises.push(...[].concat(value))
          return { data: null, error: null }
        }
        if (op === 'delete' && table === 'sessions') {
          if (fejl.sletning) return { data: null, error: { message: 'sletning afvist' } }
          db.sessions = db.sessions.filter(s => s.id !== id)
          db.exercises = db.exercises.filter(e => e.session_id !== id)
          return { data: null, error: null }
        }
        return { data: null, error: null }
      }
      const query = {
        insert(v) { op = 'insert'; value = v; calls.push({ table, op, value: v }); return query },
        delete() { op = 'delete'; calls.push({ table, op }); return query },
        eq(_k, v) { id = v; return query },
        select() { return query },
        single() { return Promise.resolve(svar()) },
        then(resolve, reject) { return Promise.resolve(svar()).then(resolve, reject) },
      }
      return query
    },
  }
  const lav = () => lavProgramHandlinger({
    setCopyingSession: v => { (state.CopyingSession ??= []).push(v) },
    weeks: [{ id: 'u1', week_number: 1, sessions: [] }, { id: 'u2', week_number: 2, sessions: db.sessions.map(s => ({ ...s, exercises: db.exercises.filter(e => e.session_id === s.id) })) }],
    athleteLogs: [], exerciseLibrary: [], athletes: [{ id: 'a' }], selectedAthlete: { id: 'a' },
    calendarWeeks: {}, blockPlan: [], fetchWeeks: () => {}, fetchExerciseLibrary: () => {},
    fetchCalendarWeeks: async () => {}, fetchAthleteWeekSummaries: () => {},
    showFlash: (msg, type) => { flashes.push({ msg, type }) }, programCopyEnabled: true, setWeeks: () => {},
  })
  return { lav, db, calls, flashes, state }
}

const pas = id => ({ id, title: 'Pas A', weekday: 1, exercises: [
  { name: 'Squat', sets: 3, reps: '5', exercise_order: 0 },
  { name: 'Baenk', sets: 3, reps: '5', exercise_order: 1 },
  { name: 'Doedloeft', sets: 1, reps: '5', exercise_order: 2 },
] })

test('3592 fejl midt i kopien: det nye pas slettes igen, en dansk besked, nyt forsoeg giver et helt pas', async () => {
  const f = setup({ exercises: 1 })
  await f.lav().copySessionToWeek(pas('k1'), 'u2')
  assert.equal(f.db.sessions.length, 0, 'intet halvt pas bliver staaende')
  assert.equal(f.flashes.length, 1)
  assert.equal(f.flashes[0].type, 'error')
  assert.equal(f.flashes[0].msg, 'Passet blev ikke kopieret. Prøv igen.')
  assert.equal(f.state.CopyingSession, undefined, 'dialogen bliver aaben til nyt forsoeg')
  await f.lav().copySessionToWeek(pas('k1'), 'u2')
  assert.equal(f.db.sessions.length, 1, 'aldrig to pas')
  assert.equal(f.db.exercises.length, 3)
  assert.deepEqual(f.state.CopyingSession, [null])
})

test('3592 kan det halve pas ikke slettes, genbruger nyt forsoeg det i stedet for at lave et pas mere', async () => {
  const fejl = { exercises: 1, sletning: true }
  const f = setup(fejl)
  await f.lav().copySessionToWeek(pas('k2'), 'u2')
  assert.equal(f.db.sessions.length, 1)
  assert.equal(f.db.exercises.length, 0, 'oevelserne skrives alt eller intet')
  assert.equal(f.flashes.length, 1)
  assert.equal(f.flashes[0].type, 'error')
  assert.match(f.flashes[0].msg, /Prøv igen, så fyldes samme pas/)
  fejl.sletning = false
  await f.lav().copySessionToWeek(pas('k2'), 'u2')
  assert.equal(f.db.sessions.length, 1, 'aldrig to pas')
  assert.equal(f.calls.filter(c => c.table === 'sessions' && c.op === 'insert').length, 1)
  assert.equal(f.db.exercises.length, 3)
  assert.ok(f.db.exercises.every(e => e.session_id === f.db.sessions[0].id))
  assert.deepEqual(f.state.CopyingSession, [null])
})

test('3592 oevelserne indsaettes i et kald, saa en fejl ikke efterlader nogle af dem', async () => {
  const f = setup({ exercises: 0 })
  await f.lav().copySessionToWeek(pas('k3'), 'u2')
  const ex = f.calls.filter(c => c.table === 'exercises')
  assert.equal(ex.length, 1)
  assert.equal(ex[0].value.length, 3)
  assert.equal(f.flashes.length, 0)
})
