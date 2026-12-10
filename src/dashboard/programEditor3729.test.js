import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// Ordre 3729: dobbelttryk i coachens programeditor. Tilfoej uge, Opret uger fra
// blokplan, Tilfoej pas, Kopier pas og Kopier oevelse giver kun een raekke pr. tryk-
// serie, og spaerren slippes foerst efter genindlaesningen. Kun databasegraensen
// erstattes; syntetiske data.
const key = Symbol.for('PROGRAMEDITOR-3729.database')
const guard = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '../supabase' || specifier === '../supabase.js') return {
      url: 'data:text/javascript,export const supabase = { from(table) { return globalThis[Symbol.for("PROGRAMEDITOR-3729.database")].from(table) } }; export const withRetry = fn => fn()',
      shortCircuit: true,
    }
    if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + '.js', context)
    return nextResolve(specifier, context)
  },
})
let lavProgramHandlinger
try { ;({ lavProgramHandlinger } = await import('./programHandlinger.js')) } finally { guard.deregister() }

// Svar og genindlaesning kommer foerst, naar testen slipper dem (langsom telefon).
function setup({ holdReload = false } = {}) {
  const calls = [], refresh = [], venter = [], genlaes = []
  let nr = 0
  globalThis[key] = {
    from(table) {
      const query = {
        insert(value) { calls.push({ table, op: 'insert', value }); return query },
        select() { return query },
        single() { return query },
        eq() { return query },
        then(resolve, reject) {
          const p = Promise.resolve({ data: { id: `ny-${++nr}` }, error: null })
          return new Promise(r => venter.push(() => r(p))).then(resolve, reject)
        },
      }
      return query
    },
  }
  const args = {
    weeks: [
      { id: 'u1', week_number: 1, sessions: [{ id: 's1', title: 'Pas A', weekday: 1, exercises: [{ id: 'e1', name: 'Squat', sets: 3, reps: '5', exercise_order: 0 }] }] },
      { id: 'u2', week_number: 2, sessions: [{ id: 's2', title: 'Pas B', exercises: [] }] },
    ],
    weekForm: { week_number: '', block_name: '', coach_note: '', block_description: '', start_date: '' },
    sessionForm: { title: 'Pas', weekday: null },
    exerciseForm: { name: 'Squat', sets: '3', reps: '5', intensity: '8', intensityPrefix: 'RPE', note: '' },
    planStartDate: '2026-12-07', blockPlan: [{ name: 'Styrke', weeks: 2 }],
    selectedAthlete: { id: 'a' }, athletes: [{ id: 'a' }], athleteLogs: [], calendarWeeks: {}, exerciseLibrary: [],
    setAddingWeek: () => {}, setOpenWeekId: () => {}, setWeekForm: () => {},
    setAddingSession: () => {}, setOpenSessionId: () => {}, setSessionForm: () => {},
    setAddingExercise: () => {}, setExerciseForm: () => {}, setCopyingSession: () => {}, setCopyingExercise: () => {},
    setShowBlockPlanner: () => {}, setCalBlockAthlete: () => {},
    fetchWeeks: id => {
      refresh.push(id)
      if (holdReload) return new Promise(r => genlaes.push(r))
    },
    fetchCalendarWeeks: async () => {}, fetchAthleteWeekSummaries: () => {},
    showFlash: () => {}, programCopyEnabled: false, setWeeks: () => {},
  }
  return { make: () => lavProgramHandlinger(args), calls, refresh, venter, genlaes }
}

const tick = () => new Promise(r => setTimeout(r, 0))
const slip = async f => { await tick(); while (f.venter.length) { f.venter.shift()(); await tick() } }
const inserts = (f, table) => f.calls.filter(c => c.table === table && c.op === 'insert')

const handlinger = [
  { navn: 'addWeek', tabel: 'weeks', kald: h => h.addWeek() },
  { navn: 'generateWeeksFromPlan', tabel: 'weeks', kald: h => h.generateWeeksFromPlan('a') },
  { navn: 'addSession', tabel: 'sessions', kald: h => h.addSession('u2') },
  { navn: 'copySessionToWeek', tabel: 'sessions', kald: h => h.copySessionToWeek({ title: 'Pas A', exercises: [{ name: 'Squat', sets: 3, reps: '5', exercise_order: 0 }] }, 'u2') },
  { navn: 'copyExerciseToSession', tabel: 'exercises', kald: h => h.copyExerciseToSession({ name: 'Squat', sets: 3, reps: '5' }, 's2') },
  { navn: 'addExercise', tabel: 'exercises', kald: h => h.addExercise('s2') },
]

for (const { navn, tabel, kald } of handlinger) {
  test(`3729 ${navn}: to tryk lige efter hinanden giver een indsaettelse`, async () => {
    const f = setup()
    // Hvert render laver nye handlere; det andet tryk kommer fra et nyt render.
    const foerste = kald(f.make())
    const andet = kald(f.make())
    await slip(f)
    await Promise.all([foerste, andet])
    assert.equal(inserts(f, tabel).length, 1)
    assert.deepEqual(f.refresh, ['a'])
  })

  test(`3729 ${navn}: spaerren holder til genindlaesningen er faerdig`, async () => {
    const f = setup({ holdReload: true })
    const foerste = kald(f.make())
    await slip(f)
    assert.equal(f.genlaes.length, 1)
    // Svaret er kommet, men ugerne er ikke genindlaest: et tryk nu ville bruge gammel orden.
    const imellem = kald(f.make())
    await slip(f)
    assert.equal(inserts(f, tabel).length, 1)
    f.genlaes.shift()()
    await Promise.all([foerste, imellem])
    // Efter genindlaesningen virker knappen igen.
    const efter = kald(f.make())
    await slip(f)
    f.genlaes.shift()?.()
    await efter
    assert.equal(inserts(f, tabel).length, 2)
  })
}

test('3729 tilfoej uge og opret uger fra blokplan deler spaerre for samme atlet', async () => {
  const f = setup()
  const a = f.make().addWeek()
  const b = f.make().generateWeeksFromPlan('a')
  await slip(f)
  await Promise.all([a, b])
  assert.equal(inserts(f, 'weeks').length, 1)
})

test('3729 spaerren er pr. maal: to forskellige pas kan faa en oevelse samtidig', async () => {
  const f = setup()
  const a = f.make().addExercise('s1')
  const b = f.make().addExercise('s2')
  await slip(f)
  assert.deepEqual(await Promise.all([a, b]), [true, true])
  assert.equal(inserts(f, 'exercises').length, 2)
})
