import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'

// Ordre 3444: coachens Program. Kun databasegraensen erstattes; syntetiske data.
const key = Symbol.for('PROGRAM-RET-3444.database')
const guard = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '../supabase' || specifier === '../supabase.js') return {
      url: 'data:text/javascript,export const supabase = { from(table) { return globalThis[Symbol.for("PROGRAM-RET-3444.database")].from(table) } }; export const withRetry = fn => fn()',
      shortCircuit: true,
    }
    if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + '.js', context)
    return nextResolve(specifier, context)
  },
})
let lavProgramHandlinger
try { ;({ lavProgramHandlinger } = await import('./dashboard/programHandlinger.js')) } finally { guard.deregister() }

function setup({ failUpdateId = null, extra = {} } = {}) {
  const calls = [], state = {}, flashes = []
  globalThis[key] = {
    from(table) {
      const query = {
        insert(value) { calls.push({ table, op: 'insert', value }); return Promise.resolve({ data: null, error: null }) },
        update(value) {
          return { eq(_col, id) {
            calls.push({ table, op: 'update', id, value })
            return Promise.resolve(id === failUpdateId ? { data: null, error: { message: 'afvist' } } : { data: null, error: null })
          } }
        },
      }
      return query
    },
  }
  const setter = name => value => { (state[name] ??= []).push(value) }
  const args = {
    setShowBlockPlanner: setter('ShowBlockPlanner'), setCalBlockAthlete: setter('CalBlockAthlete'), setWeekDateFill: setter('WeekDateFill'),
    weeks: [{ id: 'u3', week_number: 3, start_date: '2026-12-07' }], athleteLogs: [], exerciseLibrary: [],
    athletes: [{ id: 'a' }], selectedAthlete: { id: 'a' }, calendarWeeks: {},
    planStartDate: '2026-12-14', blockPlan: [{ name: 'Opbygning', weeks: 2 }],
    weekForm: {}, sessionForm: {}, exerciseForm: {},
    fetchWeeks: () => {}, fetchCalendarWeeks: async () => {}, fetchAthleteWeekSummaries: () => {},
    showFlash: (text, type) => flashes.push({ text, type }), programCopyEnabled: true, setWeeks: () => {},
    ...extra,
  }
  return { h: lavProgramHandlinger(args), calls, state, flashes }
}

test('3444 fund 1: "Opret N uger" i Program bruger den valgte atlet, ogsaa naar klikket sendes med', async () => {
  const f = setup()
  await f.h.generateWeeksFromPlan({ type: 'click', target: {} })
  const ins = f.calls.filter(c => c.op === 'insert')
  assert.equal(ins.length, 1)
  assert.deepEqual(ins[0].value.map(r => [r.athlete_id, r.week_number, r.start_date]), [
    ['a', 4, '2026-12-14'], ['a', 5, '2026-12-21'],
  ])
})

test('3444 fund 1: knappen i Program sender ikke klik-eventet videre', () => {
  const src = readFileSync(new URL('./dashboard/ProgramTab.jsx', import.meta.url), 'utf8')
  assert.doesNotMatch(src, /onClick=\{generateWeeksFromPlan\}/)
})

test('3444 fund 2: "Gem datoer" viser fejl og lader panelet staa, naar en dato ikke gemmes', async () => {
  const rows = [{ id: 'u1', start_date: '2026-11-23' }, { id: 'u2', start_date: '2026-11-30' }]
  const f = setup({ failUpdateId: 'u2', extra: { weekDateFill: { rows, saving: false } } })
  await f.h.applyWeekDateFill()
  assert.equal(f.calls.filter(c => c.op === 'update').length, 2)
  assert.ok(f.flashes.some(x => x.type === 'error'), 'fejl skal vises')
  assert.ok(!f.flashes.some(x => x.type === 'success'), 'ingen succes ved fejl')
  assert.ok(!(f.state.WeekDateFill || []).includes(null), 'panelet lukkes ikke')
  const sidste = f.state.WeekDateFill.at(-1)
  assert.equal(typeof sidste, 'function')
  assert.deepEqual(sidste({ rows, saving: true }), { rows, saving: false })
})

test('3444 fund 2: "Gem datoer" uden fejl lukker panelet og melder antal', async () => {
  const rows = [{ id: 'u1', start_date: '2026-11-23' }, { id: 'u2', start_date: '2026-11-30' }]
  const f = setup({ extra: { weekDateFill: { rows, saving: false } } })
  await f.h.applyWeekDateFill()
  assert.equal(f.state.WeekDateFill.at(-1), null)
  assert.deepEqual(f.flashes, [{ text: '2 uger fik en dato', type: 'success' }])
})
