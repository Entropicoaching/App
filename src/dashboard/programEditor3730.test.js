import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// Ordre 3730: coachens programeditor viser en dansk fejllinje, naar databasen afviser
// sletning, startdato, bibliotek, ugegenerering, kalenderuge og kopiering af uge.
// Kun databasegraensen erstattes; syntetiske data.
const key = Symbol.for('PROGRAMEDITOR-3730.database')
const guard = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '../supabase' || specifier === '../supabase.js') return {
      url: 'data:text/javascript,export const supabase = { from(table) { return globalThis[Symbol.for("PROGRAMEDITOR-3730.database")].from(table) } }; export const withRetry = fn => fn()',
      shortCircuit: true,
    }
    if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + '.js', context)
    return nextResolve(specifier, context)
  },
})
let lavProgramHandlinger
try { ;({ lavProgramHandlinger } = await import('./programHandlinger.js')) } finally { guard.deregister() }

function setup({ failTables = [], coachTabCleanup = false } = {}) {
  const calls = [], flashes = [], refresh = []
  let closed = false
  globalThis[key] = {
    from(table) {
      const error = failTables.includes(table) ? { message: 'skrivning afvist' } : null
      let op = 'select'
      const query = {
        insert(value) { op = 'insert'; calls.push({ table, op, value }); return query },
        update(value) { op = 'update'; calls.push({ table, op, value }); return query },
        delete() { op = 'delete'; calls.push({ table, op }); return query },
        select() { return query },
        single() { return query },
        eq() { return query },
        then(resolve, reject) {
          const data = !error && op === 'insert' ? { id: `ny-${table}` } : null
          return Promise.resolve({ data, error }).then(resolve, reject)
        },
      }
      return query
    },
  }
  const week = { id: 'u1', week_number: 1, start_date: '2026-12-07', sessions: [
    { id: 's1', title: 'A', session_order: 0, exercises: [{ id: 'e1', name: 'Squat', exercise_order: 0 }] },
  ] }
  const args = {
    coachTabCleanup,
    weeks: [week], selectedAthlete: { id: 'a' }, athletes: [{ id: 'a' }], athleteLogs: [], calendarWeeks: {},
    blockPlan: [{ id: 1, name: 'Base', weeks: 2 }], planStartDate: '2026-12-14', exerciseLibrary: [],
    session: { user: { id: 'c' } },
    askConfirm: (_text, fn) => fn(),
    fetchWeeks: id => { refresh.push(id) }, fetchCalendarWeeks: async () => {}, fetchAthleteWeekSummaries: () => {},
    fetchExerciseLibrary: () => { refresh.push('bib') },
    setShowBlockPlanner: v => { if (v === false) closed = true }, setCalBlockAthlete: () => {},
    setOpenWeekId: () => {}, setOpenSessionId: () => {}, setCopyingWeek: () => {},
    showFlash: (msg, type) => { flashes.push({ msg, type }) }, programCopyEnabled: false, setWeeks: () => {},
  }
  return { h: lavProgramHandlinger(args), week, calls, flashes, refresh, closed: () => closed }
}

const fejl = f => f.flashes.filter(x => x.type === 'error')

test('3730 deleteWeekLegacy: afvist sletning viser fejl og lader ugen staa', async () => {
  const f = setup({ failTables: ['weeks'] })
  f.h.deleteWeek('u1')
  await new Promise(r => setTimeout(r, 0))
  assert.equal(fejl(f).length, 1)
  assert.match(fejl(f)[0].msg, /ikke slettet/)
  assert.deepEqual(f.refresh, [])
})

test('3730 deleteWeekLegacy: lykket sletning genindlaeser uden fejl', async () => {
  const f = setup()
  f.h.deleteWeek('u1')
  await new Promise(r => setTimeout(r, 0))
  assert.equal(fejl(f).length, 0)
  assert.deepEqual(f.refresh, ['a'])
})

test('3730 setBlockStartDate: afvist datoskrivning viser fejl', async () => {
  const f = setup({ failTables: ['weeks'], coachTabCleanup: true })
  await f.h.setBlockStartDate('a', [{ id: 'u1', week_number: 1, start_date: null }], '2026-12-14')
  assert.equal(fejl(f).length, 1)
  assert.match(fejl(f)[0].msg, /Datoerne blev ikke gemt/)
})

test('3730 generateWeeksFromPlan: afvist insert viser fejl og lukker ikke planlaeggeren', async () => {
  const f = setup({ failTables: ['weeks'], coachTabCleanup: true })
  await f.h.generateWeeksFromPlan('a')
  assert.equal(fejl(f).length, 1)
  assert.equal(f.closed(), false)
})

test('3730 createCalendarWeek: afvist insert giver fejl, ikke "Uge oprettet"', async () => {
  const f = setup({ failTables: ['weeks'], coachTabCleanup: true })
  await f.h.createCalendarWeek('a', 2, '2026-12-14')
  assert.equal(fejl(f).length, 1)
  assert.ok(!f.flashes.some(x => /Uge oprettet/.test(x.msg)))
})

test('3730 bibliotek: afvist sletning og tilfoejelse viser fejl', async () => {
  const f = setup({ failTables: ['exercise_library'], coachTabCleanup: true })
  f.h.deleteLibraryExercise('l1')
  await new Promise(r => setTimeout(r, 0))
  await f.h.addToLibraryQuick('Row')
  assert.equal(fejl(f).length, 2)
  assert.deepEqual(f.refresh, [])
})

test('3730 kopierUge: afvist ugeinsert giver fejl og ingen pas', async () => {
  const f = setup({ failTables: ['weeks'], coachTabCleanup: true })
  await f.h.copyWeek('u1')
  assert.equal(fejl(f).length, 1)
  assert.equal(f.calls.filter(c => c.table === 'sessions').length, 0)
})

test('3730 kopierUge: afvist pas og oevelse melder delvis kopi, ikke succes', async () => {
  for (const table of ['sessions', 'exercises']) {
    const f = setup({ failTables: [table], coachTabCleanup: true })
    await f.h.copyWeek('u1')
    assert.equal(fejl(f).length, 1, table)
    assert.match(fejl(f)[0].msg, /delvist kopieret/)
    assert.ok(!f.flashes.some(x => /Uge kopieret/.test(x.msg)))
  }
})

test('3730 kopierUge: lykket kopi melder succes', async () => {
  const f = setup({ coachTabCleanup: true })
  await f.h.copyWeek('u1')
  assert.equal(fejl(f).length, 0)
  assert.ok(f.flashes.some(x => /Uge kopieret/.test(x.msg)))
})
