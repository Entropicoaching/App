import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// Ordre 3598: ugenummer skal vaere et helt tal fra 1 og op og ikke brugt.
// Kun databasegraensen erstattes; alle kald holdes i hukommelsen. Syntetiske data.
const key = Symbol.for('PROGRAM-UGENUMMER-3598.database')
const guard = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '../supabase' || specifier === '../supabase.js') return {
      url: 'data:text/javascript,export const supabase = { from(table) { return globalThis[Symbol.for("PROGRAM-UGENUMMER-3598.database")].from(table) } }; export const withRetry = fn => fn()',
      shortCircuit: true,
    }
    if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + '.js', context)
    return nextResolve(specifier, context)
  },
})
let lavProgramHandlinger
try { ;({ lavProgramHandlinger } = await import('./dashboard/programHandlinger.js')) } finally { guard.deregister() }

function setup({ weekForm = {} } = {}) {
  const calls = [], flashes = [], state = {}
  globalThis[key] = {
    from(table) {
      const call = { table, ids: [] }
      calls.push(call)
      const query = {
        update(value) { call.op = 'update'; call.value = value; return query },
        insert(value) { call.op = 'insert'; call.value = value; return query },
        select() { return query },
        single() { return query },
        eq(kolonne, id) { call.ids.push([kolonne, id]); return query },
        then(resolve, reject) { return Promise.resolve({ data: { id: 'ny' }, error: null }).then(resolve, reject) },
      }
      return query
    },
  }
  const setter = name => value => { (state[name] ??= []).push(value) }
  const args = {
    setAddingWeek: setter('AddingWeek'), setEditingWeek: setter('EditingWeek'), setOpenWeekId: setter('OpenWeekId'), setWeekForm: setter('WeekForm'),
    weeks: [{ id: 'u1', week_number: 1, sessions: [] }, { id: 'u2', week_number: 2, sessions: [] }],
    athleteLogs: [], exerciseLibrary: [], athletes: [{ id: 'a' }], selectedAthlete: { id: 'a' }, calendarWeeks: {}, blockPlan: [],
    weekForm: { week_number: '', block_name: '', coach_note: '', block_description: '', start_date: '', ...weekForm },
    fetchWeeks: () => {}, fetchCalendarWeeks: async () => {}, fetchAthleteWeekSummaries: () => {},
    showFlash: (msg, type) => { flashes.push({ msg, type }) }, programCopyEnabled: true, setWeeks: () => {},
  }
  return { h: lavProgramHandlinger(args), calls, flashes, state }
}

const UGYLDIGE = ['abc', '0', '-3', '2', '1.5', '1e2', ' 2 ']

test('3598 tilfoej uge: ugyldigt eller brugt ugenummer giver besked og intet gem', async () => {
  for (const week_number of UGYLDIGE) {
    const f = setup({ weekForm: { week_number } })
    await f.h.addWeek()
    assert.equal(f.calls.length, 0, `ugenummer ${JSON.stringify(week_number)} maa ikke gemmes`)
    assert.equal(f.flashes.length, 1)
    assert.equal(f.flashes[0].type, 'error')
    assert.match(f.flashes[0].msg, /Ugenummeret/)
    assert.equal(f.state.AddingWeek, undefined, 'formularen bliver aaben')
  }
})

test('3598 tilfoej uge: tomt felt giver naeste nummer, gyldigt nummer gemmes', async () => {
  const tomt = setup()
  await tomt.h.addWeek()
  assert.equal(tomt.calls[0].value.week_number, 3)
  const gyldigt = setup({ weekForm: { week_number: ' 7 ' } })
  await gyldigt.h.addWeek()
  assert.equal(gyldigt.calls[0].value.week_number, 7)
  assert.equal(gyldigt.flashes.length, 0)
})

test('3598 ret uge: ugyldigt eller brugt ugenummer giver besked og intet gem', async () => {
  for (const week_number of ['', ...UGYLDIGE]) {
    const f = setup({ weekForm: { week_number } })
    await f.h.updateWeek('u1')
    assert.equal(f.calls.length, 0, `ugenummer ${JSON.stringify(week_number)} maa ikke gemmes`)
    assert.equal(f.flashes[0].type, 'error')
    assert.equal(f.state.EditingWeek, undefined)
  }
})

test('3598 ret uge: eget nummer og frit nummer gemmes', async () => {
  for (const [week_number, forventet] of [['1', 1], ['9', 9]]) {
    const f = setup({ weekForm: { week_number } })
    await f.h.updateWeek('u1')
    assert.equal(f.calls[0].value.week_number, forventet)
    assert.deepEqual(f.calls[0].ids, [['id', 'u1']])
    assert.deepEqual(f.state.EditingWeek, [null])
  }
})
