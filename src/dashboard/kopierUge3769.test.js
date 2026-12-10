import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'

// Ordre 3769: !newWeek (insert uden fejl og uden svar) og ProgramTab-nulstilling af kopiFokus.
const key = Symbol.for('KOPIER-UGE-3769.database')
const guard = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '../supabase' || specifier === '../supabase.js') return {
      url: 'data:text/javascript,export const supabase = { from(table) { return globalThis[Symbol.for("KOPIER-UGE-3769.database")].from(table) } }; export const withRetry = fn => fn()',
      shortCircuit: true,
    }
    if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + '.js', context)
    return nextResolve(specifier, context)
  },
})
let lavProgramHandlinger
try { ;({ lavProgramHandlinger } = await import('./programHandlinger.js')) } finally { guard.deregister() }

const kilde = { id: 'u1', week_number: 1, start_date: '2026-11-30', block_name: 'Blok 1', sessions: [{ id: 's1', title: 'Pas A', session_order: 0, exercises: [] }] }

function setup(svar) {
  const calls = [], flashes = [], refresh = []
  globalThis[key] = {
    from(table) {
      const query = {
        insert(value) { calls.push({ table, value }); return query },
        select() { return query },
        single() { return Promise.resolve(svar) },
      }
      return query
    },
  }
  const noop = () => {}
  const h = lavProgramHandlinger({
    setCopyingSession: noop, setCopyingWeek: noop, setCopyingExercise: noop, setOpenWeekId: noop, setOpenSessionId: noop,
    weeks: [kilde], athleteLogs: [], exerciseLibrary: [], athletes: [{ id: 'a' }], selectedAthlete: { id: 'a' },
    calendarWeeks: {}, blockPlan: [], coachTabCleanup: true,
    fetchWeeks: id => { refresh.push(id) }, fetchExerciseLibrary: noop, fetchCalendarWeeks: async () => {}, fetchAthleteWeekSummaries: noop,
    showFlash: (msg, type) => { flashes.push({ msg, type }) }, setWeeks: noop,
  })
  return { h, calls, flashes, refresh }
}

test('3769 kopier uge: weeks.insert med fejl giver false og en dansk linje', async () => {
  const f = setup({ data: null, error: { message: 'afvist' } })
  assert.equal(await f.h.copyWeek('u1'), false)
  assert.equal(f.flashes.length, 1)
  assert.equal(f.flashes[0].type, 'error')
  assert.match(f.flashes[0].msg, /Ugen/)
  assert.deepEqual(f.calls.map(c => c.table), ['weeks'])
  assert.deepEqual(f.refresh, [])
})

test('3769 kopier uge: !newWeek uden fejl giver false og en dansk linje', async () => {
  const f = setup({ data: null, error: null })
  assert.equal(await f.h.copyWeek('u1'), false)
  assert.equal(f.flashes.length, 1)
  assert.equal(f.flashes[0].type, 'error')
  assert.match(f.flashes[0].msg, /Ugen/)
  assert.deepEqual(f.calls.map(c => c.table), ['weeks'])
})

test('3769 kopier uge: succes giver true', async () => {
  const f = setup({ data: { id: 'ny' }, error: null })
  assert.equal(await f.h.copyWeek('u1'), true)
})

test('3769 ProgramTab nulstiller kopiFokus ved false og undefined, kun true beholder det', () => {
  const kilde = readFileSync(new URL('./ProgramTab.jsx', import.meta.url), 'utf8')
  const linje = kilde.split('\n').find(l => l.includes('kopiFokus.current = { foerIds'))
  assert.ok(linje, 'knappen findes')
  assert.match(linje, /\(await copyWeek\(weeks\[weeks\.length - 1\]\.id\)\) !== true\) kopiFokus\.current = null/)
  // samme vilkaar som knappen: false og undefined nulstiller, true gør ikke
  const nulstiller = svar => svar !== true
  assert.deepEqual([false, undefined, true].map(nulstiller), [true, true, false])
})
