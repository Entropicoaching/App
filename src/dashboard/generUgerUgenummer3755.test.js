import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// Ordre 3755: generateWeeksFromPlan afviser ugenumre over 2147483647 uden skrivning.
// Kun databasegraensen erstattes; syntetiske data i hukommelsen.
const key = Symbol.for('GENER-UGER-UGENUMMER-3755.database')
const guard = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '../supabase' || specifier === '../supabase.js') return {
      url: 'data:text/javascript,export const supabase = { from(table) { return globalThis[Symbol.for("GENER-UGER-UGENUMMER-3755.database")].from(table) } }; export const withRetry = fn => fn()',
      shortCircuit: true,
    }
    if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + '.js', context)
    return nextResolve(specifier, context)
  },
})
let lavProgramHandlinger
try { ;({ lavProgramHandlinger } = await import('./programHandlinger.js')) } finally { guard.deregister() }

function setup({ sidsteNummer, blockPlan }) {
  const calls = [], flashes = []
  globalThis[key] = {
    from(table) {
      const call = { table }
      calls.push(call)
      return { insert(value) { call.value = value; return Promise.resolve({ data: null, error: null }) } }
    },
  }
  const args = {
    weeks: [{ id: 'u1', week_number: sidsteNummer, sessions: [] }], athleteLogs: [], exerciseLibrary: [],
    athletes: [{ id: 'a' }], selectedAthlete: { id: 'a' }, calendarWeeks: {}, planStartDate: '2026-12-14', blockPlan,
    fetchWeeks: () => {}, fetchCalendarWeeks: async () => {}, fetchAthleteWeekSummaries: () => {},
    setShowBlockPlanner: () => {}, setCalBlockAthlete: () => {},
    showFlash: (msg, type) => { flashes.push({ msg, type }) }, setWeeks: () => {},
  }
  return { h: lavProgramHandlinger(args), calls, flashes }
}

test('3755 generer uger: ugenummer over grænsen giver dansk linje og ingen skrivning', async () => {
  const f = setup({ sidsteNummer: 2147483646, blockPlan: [{ name: 'Basis', weeks: 3 }] })
  await f.h.generateWeeksFromPlan('a')
  assert.equal(f.calls.length, 0)
  assert.equal(f.flashes.length, 1)
  assert.equal(f.flashes[0].type, 'error')
  assert.match(f.flashes[0].msg, /Ugenummeret skal være et helt tal fra 1 til 2147483647/)
})

test('3755 generer uger: ugenummer præcis på grænsen gemmes', async () => {
  const f = setup({ sidsteNummer: 2147483645, blockPlan: [{ name: 'Basis', weeks: 2 }] })
  await f.h.generateWeeksFromPlan('a')
  assert.equal(f.calls[0].value.length, 2)
  assert.equal(f.calls[0].value[1].week_number, 2147483647)
  assert.equal(f.flashes.length, 0)
})
