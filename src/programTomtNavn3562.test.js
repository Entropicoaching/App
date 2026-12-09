import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// Ordre 3562: tomt navn paa oevelse og tom titel paa pas maa ikke gemmes blankt.
// Kun databasegraensen erstattes; alle kald holdes i hukommelsen. Syntetiske data.
const key = Symbol.for('PROGRAM-TOMT-NAVN-3562.database')
const guard = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '../supabase' || specifier === '../supabase.js') return {
      url: 'data:text/javascript,export const supabase = { from(table) { return globalThis[Symbol.for("PROGRAM-TOMT-NAVN-3562.database")].from(table) } }; export const withRetry = fn => fn()',
      shortCircuit: true,
    }
    if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + '.js', context)
    return nextResolve(specifier, context)
  },
})
let lavProgramHandlinger
try { ;({ lavProgramHandlinger } = await import('./dashboard/programHandlinger.js')) } finally { guard.deregister() }

function setup({ exerciseForm = {}, sessionForm = { title: '', weekday: null } } = {}) {
  const calls = [], state = {}, refresh = [], flashes = []
  globalThis[key] = {
    from(table) {
      const call = { table, ids: [] }
      calls.push(call)
      const query = {
        update(value) { call.op = 'update'; call.value = value; return query },
        insert(value) { call.op = 'insert'; call.value = value; return query },
        eq(kolonne, id) { call.ids.push([kolonne, id]); return query },
        then(resolve, reject) { return Promise.resolve({ data: null, error: null }).then(resolve, reject) },
      }
      return query
    },
  }
  const setter = name => value => { (state[name] ??= []).push(value) }
  const ex = { id: 'e1', name: 'Squat', sets: 4, reps: '5', intensity: 'RPE 8', note: null, exercise_order: 0 }
  const args = {
    setEditingExercise: setter('EditingExercise'), setExerciseForm: setter('ExerciseForm'),
    setAddingExercise: setter('AddingExercise'), setEditingSession: setter('EditingSession'),
    weeks: [{ id: 'u1', week_number: 1, sessions: [{ id: 's1', title: 'Dag A', weekday: 1, session_order: 0, exercises: [ex] }] }],
    athleteLogs: [], exerciseLibrary: [{ id: 'l1', name: 'Squat' }],
    athletes: [{ id: 'a' }], selectedAthlete: { id: 'a' }, calendarWeeks: {}, blockPlan: [],
    exerciseForm: { name: '', sets: '4', reps: '5', intensity: '8', intensityPrefix: 'RPE', note: '', ...exerciseForm },
    sessionForm,
    fetchWeeks: id => { refresh.push(id) }, fetchCalendarWeeks: async () => {}, fetchAthleteWeekSummaries: () => {},
    showFlash: (msg, type) => { flashes.push({ msg, type }) }, programCopyEnabled: true, setWeeks: () => {},
  }
  return { h: lavProgramHandlinger(args), calls, state, refresh, flashes }
}

test('3562 ret oevelse: tomt eller blankt navn beholder det gamle navn', async () => {
  for (const name of ['', '   ']) {
    const f = setup({ exerciseForm: { name } })
    assert.equal(await f.h.updateExercise('e1'), true)
    assert.equal(f.calls[0].table, 'exercises')
    assert.equal(f.calls[0].value.name, 'Squat', `navn ${JSON.stringify(name)} maa ikke gemmes blankt`)
  }
})

test('3562 ret oevelse: udfyldt navn gemmes stadig, ogsaa med biblioteksnavn', async () => {
  const f = setup({ exerciseForm: { name: '  squat ' } })
  await f.h.updateExercise('e1')
  assert.equal(f.calls[0].value.name, 'Squat')
  const g = setup({ exerciseForm: { name: 'Bænk' } })
  await g.h.updateExercise('e1')
  assert.equal(g.calls[0].value.name, 'Bænk')
})

test('3562 ny oevelse: blankt navn bliver Øvelse, ikke mellemrum', async () => {
  const f = setup({ exerciseForm: { name: '   ' } })
  assert.equal(await f.h.addExercise('s1'), true)
  assert.equal(f.calls[0].op, 'insert')
  assert.equal(f.calls[0].value.name, 'Øvelse')
})

test('3562 ret pas: tom eller blank titel beholder den gamle titel', async () => {
  for (const title of ['', '   ']) {
    const f = setup({ sessionForm: { title, weekday: 3 } })
    await f.h.updateSession('s1')
    assert.equal(f.calls[0].table, 'sessions')
    assert.deepEqual(f.calls[0].value, { title: 'Dag A', weekday: 3 }, `titel ${JSON.stringify(title)} maa ikke gemmes blank`)
  }
})

test('3562 ret pas: udfyldt titel og ugedag gemmes uaendret', async () => {
  const f = setup({ sessionForm: { title: 'Dag B', weekday: null } })
  await f.h.updateSession('s1')
  assert.deepEqual(f.calls[0].value, { title: 'Dag B', weekday: null })
  assert.deepEqual(f.state.EditingSession, [null])
  assert.deepEqual(f.refresh, ['a'])
})
