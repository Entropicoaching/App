import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// Ordre 3725: coachens levende "Kopiér seneste uge" (programCopyEnabled er ikke sat,
// saa copyWeek gaar til kopierUge) og kopi af pas og oevelser.
// Kun databasegraensen erstattes; alle kald holdes i hukommelsen.
const key = Symbol.for('KOPIER-UGE-3725.database')
const guard = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '../supabase' || specifier === '../supabase.js') return {
      url: 'data:text/javascript,export const supabase = { from(table) { return globalThis[Symbol.for("KOPIER-UGE-3725.database")].from(table) } }; export const withRetry = fn => fn()',
      shortCircuit: true,
    }
    if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + '.js', context)
    return nextResolve(specifier, context)
  },
})
let lavProgramHandlinger
try { ;({ lavProgramHandlinger } = await import('./programHandlinger.js')) } finally { guard.deregister() }

const kilde = {
  id: 'u1', week_number: 1, start_date: '2026-11-30', block_name: 'Blok 1', block_description: 'Styrke', coach_note: '',
  sessions: [
    { id: 's1', title: 'Pas A', session_order: 0, weekday: 1, exercises: [{ id: 'e1', name: 'Squat', sets: 3, reps: '5', exercise_order: 0 }, { id: 'e2', name: 'Bænk', sets: 3, reps: '5', exercise_order: 2 }] },
    { id: 's2', title: 'Pas B', session_order: 2, weekday: 4, exercises: [] },
  ],
}

// failTables: tabeller hvis skrivning returnerer error
function setup(failTables = [], { programCopyEnabled } = {}) {
  const calls = [], refresh = [], flashes = [], open = []
  let n = 0
  globalThis[key] = {
    from(table) {
      const fejl = failTables.includes(table) ? { message: 'skrivning afvist' } : null
      const query = {
        insert(value) { calls.push({ table, op: 'insert', value }); return query },
        update(value) { calls.push({ table, op: 'update', value }); return query },
        delete() { calls.push({ table, op: 'delete' }); return query },
        eq() { return query },
        select() { return query },
        single() { return Promise.resolve({ data: fejl ? null : { id: `ny-${table}-${++n}` }, error: fejl }) },
        then(resolve, reject) { return Promise.resolve({ data: null, error: fejl }).then(resolve, reject) },
      }
      return query
    },
  }
  const noop = () => {}
  const args = {
    setCopyingSession: noop, setCopyingExercise: noop, setCopyingWeek: noop,
    setOpenWeekId: id => open.push(id), setOpenSessionId: noop,
    weeks: [kilde], athleteLogs: [], exerciseLibrary: [], athletes: [{ id: 'a' }], selectedAthlete: { id: 'a' },
    calendarWeeks: {}, blockPlan: [], coachTabCleanup: true,
    fetchWeeks: id => { refresh.push(id) }, fetchExerciseLibrary: noop,
    fetchCalendarWeeks: async () => {}, fetchAthleteWeekSummaries: noop,
    showFlash: (msg, type) => { flashes.push({ msg, type }) }, programCopyEnabled, setWeeks: noop,
  }
  return { h: lavProgramHandlinger(args), calls, refresh, flashes, open }
}

test('3725 kopier uge: virker som foer, naar alt lykkes', async () => {
  const f = setup()
  const svar = await f.h.copyWeek('u1')
  assert.notEqual(svar, false)
  const uge = f.calls.find(c => c.table === 'weeks')
  assert.equal(uge.value.week_number, 2)
  assert.equal(uge.value.start_date, '2026-12-07')
  assert.equal(uge.value.block_description, 'Styrke')
  assert.equal(f.calls.filter(c => c.table === 'sessions').length, 2)
  assert.equal(f.calls.filter(c => c.table === 'exercises').length, 2)
  assert.deepEqual(f.flashes, [{ msg: 'Uge kopieret. Du kan rette alt.', type: 'success' }])
  assert.deepEqual(f.refresh, ['a'])
})

test('3725 kopier uge: afvist uge vises som fejl, intet andet skrives, knappen faar false', async () => {
  const f = setup(['weeks'])
  const svar = await f.h.copyWeek('u1')
  assert.equal(svar, false)
  assert.equal(f.flashes.length, 1)
  assert.equal(f.flashes[0].type, 'error')
  assert.equal(f.calls.filter(c => c.table !== 'weeks').length, 0)
  assert.deepEqual(f.open, [])
})

test('3725 kopier uge: afviste pas siger ugen er oprettet men mangler noget, ingen succes', async () => {
  const f = setup(['sessions'])
  await f.h.copyWeek('u1')
  assert.equal(f.flashes.length, 1)
  assert.equal(f.flashes[0].type, 'error')
  assert.match(f.flashes[0].msg, /Ugen er oprettet, men/)
  assert.equal(f.calls.filter(c => c.table === 'exercises').length, 0)
  assert.equal(f.calls.some(c => c.op === 'delete'), false)
  assert.deepEqual(f.refresh, ['a'])
})

test('3725 kopier uge: afviste oevelser siger ugen er oprettet men mangler noget, ingen succes', async () => {
  const f = setup(['exercises'])
  await f.h.copyWeek('u1')
  assert.equal(f.flashes.length, 1)
  assert.equal(f.flashes[0].type, 'error')
  assert.match(f.flashes[0].msg, /Ugen er oprettet, men/)
  assert.equal(f.calls.some(c => c.op === 'delete'), false)
  assert.deepEqual(f.refresh, ['a'])
})

test('3725 kopier oevelse: hul efter slettet oevelse giver ny sidste plads, ikke dublet', async () => {
  const f = setup()
  await f.h.copyExerciseToSession({ name: 'Dødløft', sets: 3, reps: '3' }, 's1')
  const ins = f.calls.find(c => c.table === 'exercises')
  assert.equal(ins.value.exercise_order, 3)
})

test('3725 kopier pas: hul efter slettet pas giver ny sidste plads, ikke dublet', async () => {
  const f = setup()
  await f.h.copySessionToWeek({ title: 'Pas C', exercises: [] }, 'u1')
  const ins = f.calls.find(c => c.table === 'sessions')
  assert.equal(ins.value.session_order, 3)
})
