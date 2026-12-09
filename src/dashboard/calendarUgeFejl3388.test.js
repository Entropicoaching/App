import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// Ordre 3388: kalenderens uge-oprettelse viser fejl og ingen succes, naar insert fejler.
const key = Symbol.for('CALENDAR-UGE-FEJL-3388.database')
const guard = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '../supabase' || specifier === '../supabase.js') return {
      url: 'data:text/javascript,export const supabase = { from(table) { return globalThis[Symbol.for("CALENDAR-UGE-FEJL-3388.database")].from(table) } }; export const withRetry = fn => fn()',
      shortCircuit: true,
    }
    if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + '.js', context)
    return nextResolve(specifier, context)
  },
})
let lavProgramHandlinger
try { ;({ lavProgramHandlinger } = await import('./programHandlinger.js')) } finally { guard.deregister() }

function setup(fejl) {
  const calls = [], flashes = [], state = [], refresh = []
  globalThis[key] = {
    from(table) {
      return { insert(value) { calls.push({ table, value }); return Promise.resolve({ data: null, error: fejl ? { message: 'afvist' } : null }) } }
    },
  }
  const h = lavProgramHandlinger({
    athletes: [{ id: 'a' }], selectedAthlete: { id: 'a' }, weeks: [], calendarWeeks: {},
    blockPlan: [{ name: 'Opbygning', weeks: 2 }], planStartDate: '2026-12-07',
    fetchWeeks: () => refresh.push('weeks'), fetchCalendarWeeks: async () => { refresh.push('kalender') },
    fetchAthleteWeekSummaries: () => refresh.push('resume'),
    setShowBlockPlanner: v => state.push(['planner', v]), setCalBlockAthlete: v => state.push(['atlet', v]),
    showFlash: (msg, type) => flashes.push({ msg, type }),
  })
  return { h, calls, flashes, state, refresh }
}

test('3388 createCalendarWeek: succes viser Uge oprettet som foer', async () => {
  const f = setup(false)
  await f.h.createCalendarWeek('a', 1, '2026-12-07')
  assert.equal(f.calls.length, 1)
  assert.match(f.flashes[0].msg, /Uge oprettet/)
  assert.deepEqual(f.refresh, ['kalender', 'resume', 'weeks'])
})

test('3388 createCalendarWeek: fejl giver fejlbesked, ingen succes og ingen genindlaesning', async () => {
  const f = setup(true)
  await f.h.createCalendarWeek('a', 1, '2026-12-07')
  assert.equal(f.flashes.length, 1)
  assert.equal(f.flashes[0].type, 'error')
  assert.match(f.flashes[0].msg, /afvist/)
  assert.doesNotMatch(f.flashes[0].msg, /Uge oprettet/)
  assert.deepEqual(f.refresh, [])
})

test('3388 generateWeeksFromPlan: succes lukker planneren som foer', async () => {
  const f = setup(false)
  await f.h.generateWeeksFromPlan('a')
  assert.equal(f.calls[0].value.length, 2)
  assert.deepEqual(f.state, [['planner', false], ['atlet', null]])
  assert.equal(f.flashes.length, 0)
})

test('3388 generateWeeksFromPlan: fejl holder planneren aaben og viser fejl', async () => {
  const f = setup(true)
  await f.h.generateWeeksFromPlan('a')
  assert.deepEqual(f.state, [])
  assert.equal(f.flashes.length, 1)
  assert.equal(f.flashes[0].type, 'error')
  assert.match(f.flashes[0].msg, /afvist/)
  assert.deepEqual(f.refresh, [])
})
