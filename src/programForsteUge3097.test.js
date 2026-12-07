import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'

// Ordre 3097: en ny uge i coachens Program aabner sig selv, saa coachen sparer ét tryk.
// Kun databasegraensen erstattes; alle kald holdes i hukommelsen.
const key = Symbol.for('PROGRAM-SKRIVEFEJL-3097.database')
const guard = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '../supabase' || specifier === '../supabase.js') return {
      url: 'data:text/javascript,export const supabase = { from(table) { return globalThis[Symbol.for("PROGRAM-SKRIVEFEJL-3097.database")].from(table) } }; export const withRetry = fn => fn()',
      shortCircuit: true,
    }
    if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + '.js', context)
    return nextResolve(specifier, context)
  },
})
let lavProgramHandlinger
try { ;({ lavProgramHandlinger } = await import('./dashboard/programHandlinger.js')) } finally { guard.deregister() }

function setup(failing) {
  const calls = [], state = {}
  globalThis[key] = {
    from(table) {
      const query = {
        insert(value) { calls.push({ table, op: 'insert', value }); return query },
        select() { return query },
        single() { return Promise.resolve(failing ? { data: null, error: { message: 'afvist' } } : { data: { id: 'ny-uge' }, error: null }) },
      }
      return query
    },
  }
  const setter = name => value => { (state[name] ??= []).push(value) }
  const args = {
    setAddingWeek: setter('AddingWeek'), setWeekForm: setter('WeekForm'), setOpenWeekId: setter('OpenWeekId'),
    weeks: [], athleteLogs: [], exerciseLibrary: [], athletes: [{ id: 'a' }], selectedAthlete: { id: 'a' }, calendarWeeks: {}, blockPlan: [],
    weekForm: { week_number: '', block_name: '' }, sessionForm: {}, exerciseForm: {},
    fetchWeeks: () => {}, fetchCalendarWeeks: async () => {}, fetchAthleteWeekSummaries: () => {},
    showFlash: () => {}, programCopyEnabled: true, setWeeks: () => {},
  }
  return { h: lavProgramHandlinger(args), calls, state }
}

test('3097 addWeek: den nye uge aabnes, saa coachen ikke skal trykke paa den', async () => {
  const f = setup(false)
  await f.h.addWeek()
  assert.deepEqual(f.state.OpenWeekId, ['ny-uge'])
  assert.deepEqual(f.state.AddingWeek, [false])
})

test('3097 addWeek: ved fejl aabnes intet og formularen bliver staaende', async () => {
  const f = setup(true)
  await f.h.addWeek()
  assert.equal(f.state.OpenWeekId, undefined)
  assert.equal(f.state.AddingWeek, undefined)
})
