import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// Ordre 3477: kopi af oevelse og pas faar stoerste nummer plus en, og tomt felt i raekken gemmes ikke som null.
// Kun databasegraensen erstattes; syntetiske data.
const key = Symbol.for('KOPI-RAEKKEFOELGE-3477.database')
const guard = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '../supabase' || specifier === '../supabase.js') return {
      url: 'data:text/javascript,export const supabase = { from(table) { return globalThis[Symbol.for("KOPI-RAEKKEFOELGE-3477.database")].from(table) } }; export const withRetry = fn => fn()',
      shortCircuit: true,
    }
    if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + '.js', context)
    return nextResolve(specifier, context)
  },
})
let lavProgramHandlinger
try { ;({ lavProgramHandlinger } = await import('./dashboard/programHandlinger.js')) } finally { guard.deregister() }

function setup(weeks) {
  const calls = [], flashes = []
  globalThis[key] = {
    from(table) {
      return {
        insert(value) {
          calls.push({ table, op: 'insert', value })
          const svar = { data: table === 'sessions' ? { id: 'ny-pas' } : null, error: null }
          const p = Promise.resolve(svar)
          return Object.assign(p, { select: () => ({ single: () => Promise.resolve(svar) }) })
        },
        update(value) {
          return { eq(_col, id) { calls.push({ table, op: 'update', id, value }); return Promise.resolve({ data: null, error: null }) } }
        },
      }
    },
  }
  const args = {
    setCopyingSession: () => {}, setCopyingExercise: () => {}, setEditingExercise: () => {},
    weeks, athleteLogs: [], exerciseLibrary: [], athletes: [{ id: 'a' }], selectedAthlete: { id: 'a' }, calendarWeeks: {}, blockPlan: [],
    weekForm: {}, sessionForm: {}, exerciseForm: {},
    fetchWeeks: () => {}, fetchCalendarWeeks: async () => {}, fetchAthleteWeekSummaries: () => {},
    showFlash: (text, type) => flashes.push({ text, type }), programCopyEnabled: true, setWeeks: () => {},
  }
  return { h: lavProgramHandlinger(args), calls, flashes }
}

const ex = (id, order, extra = {}) => ({ id, name: 'Oevelse ' + id, sets: 3, reps: '5', intensity: 'RPE 8', note: null, exercise_order: order, ...extra })

test('3477 kopier oevelse efter en sletning: nummeret er stoerste plus en, ikke antallet', async () => {
  // Pas med to oevelser (0 og 2); oevelse 1 er slettet. Antal er 2, som en eksisterende oevelse allerede har.
  const f = setup([{ id: 'u1', sessions: [{ id: 'maal', session_order: 0, exercises: [ex('a', 0), ex('c', 2)] }] }])
  await f.h.copyExerciseToSession(ex('kilde', 7), 'maal')
  const ins = f.calls.filter(c => c.table === 'exercises' && c.op === 'insert')
  assert.equal(ins.length, 1)
  assert.equal(ins[0].value.exercise_order, 3)
})

test('3477 kopier oevelse til tomt pas starter paa 0', async () => {
  const f = setup([{ id: 'u1', sessions: [{ id: 'maal', session_order: 0, exercises: [] }] }])
  await f.h.copyExerciseToSession(ex('kilde', 7), 'maal')
  assert.equal(f.calls[0].value.exercise_order, 0)
})

test('3477 kopier pas efter en sletning: session_order er stoerste plus en, ikke antallet', async () => {
  const f = setup([{ id: 'maal', sessions: [{ id: 'p0', session_order: 0, exercises: [] }, { id: 'p2', session_order: 2, exercises: [] }] }])
  await f.h.copySessionToWeek({ id: 'kilde', title: 'Ben', weekday: 1, exercises: [ex('x', 0), ex('y', 1)] }, 'maal')
  const pas = f.calls.filter(c => c.table === 'sessions' && c.op === 'insert')
  assert.equal(pas.length, 1)
  assert.equal(pas[0].value.session_order, 3)
  const oev = f.calls.filter(c => c.table === 'exercises' && c.op === 'insert')
  // 3592: oevelserne skrives i een indsaettelse (raekke-liste); 3477 gaelder raekkefoelgen.
  assert.deepEqual(oev.flatMap(c => [].concat(c.value)).map(v => [v.session_id, v.exercise_order]), [['ny-pas', 0], ['ny-pas', 1]])
})

test('3477 tomt saet eller tomme reps i raekken gemmes ikke som null', async () => {
  const weeks = [{ id: 'u1', sessions: [{ id: 's1', exercises: [ex('e1', 0)] }] }]
  for (const direkte of [{ sets: '' }, { sets: 'abc' }, { reps: '' }, { reps: '   ' }]) {
    const f = setup(weeks)
    assert.equal(await f.h.updateExercise('e1', direkte), true, JSON.stringify(direkte))
    assert.equal(f.calls.length, 0, 'intet skrives for ' + JSON.stringify(direkte))
    assert.equal(f.flashes.length, 0)
  }
})

test('3477 udfyldt felt i raekken gemmes stadig', async () => {
  const f = setup([{ id: 'u1', sessions: [{ id: 's1', exercises: [ex('e1', 0)] }] }])
  assert.equal(await f.h.updateExercise('e1', { reps: '6' }), true)
  assert.equal(f.calls.length, 1)
  assert.equal(f.calls[0].value.reps, '6')
  assert.equal(f.calls[0].value.sets, 3)
})
