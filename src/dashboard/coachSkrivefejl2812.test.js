import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// Ordre 2812: kopiering, udsaet og omdoeb siger det, naar skrivningen fejler.
// Kun databasegraensen erstattes; alle kald holdes i hukommelsen.
const key = Symbol.for('COACH-SKRIVEFEJL-2812.database')
const guard = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '../supabase' || specifier === '../supabase.js') return {
      url: 'data:text/javascript,export const supabase = { from(table) { return globalThis[Symbol.for("COACH-SKRIVEFEJL-2812.database")].from(table) } }; export const withRetry = fn => fn()',
      shortCircuit: true,
    }
    if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + '.js', context)
    return nextResolve(specifier, context)
  },
})
let lavProgramHandlinger
try { ;({ lavProgramHandlinger } = await import('./programHandlinger.js')) } finally { guard.deregister() }

// failTables: tabeller hvis skrivning returnerer error
function setup(failTables = []) {
  const calls = [], state = {}, refresh = [], flashes = [], library = []
  let snoozed = { a: '2026-12-01' }
  globalThis[key] = {
    from(table) {
      const fejl = failTables.includes(table) ? { message: 'skrivning afvist' } : null
      const query = {
        insert(value) { calls.push({ table, op: 'insert', value }); return query },
        update(value) { calls.push({ table, op: 'update', value }); return query },
        delete() { calls.push({ table, op: 'delete' }); return query },
        eq() { return query },
        select() { return query },
        single() { return Promise.resolve({ data: fejl ? null : { id: 'ny-pas' }, error: fejl }) },
        then(resolve, reject) { return Promise.resolve({ data: null, error: fejl }).then(resolve, reject) },
      }
      return query
    },
  }
  const setter = name => value => { (state[name] ??= []).push(value) }
  const args = {
    setCopyingSession: setter('CopyingSession'), setCopyingExercise: setter('CopyingExercise'),
    setEditingLibraryEx: setter('EditingLibraryEx'), setSnoozedAthletes: fn => { snoozed = fn(snoozed) },
    weeks: [{ id: 'u1', week_number: 1, sessions: [{ id: 's1', exercises: [] }] }, { id: 'u2', week_number: 2, sessions: [] }],
    athleteLogs: [], exerciseLibrary: [{ id: 'l1', name: 'Gammelt navn' }], athletes: [{ id: 'a' }], selectedAthlete: { id: 'a' },
    calendarWeeks: {}, blockPlan: [], libraryEditForm: { name: 'Nyt navn', category: 'Ben' },
    fetchWeeks: id => { refresh.push(id) }, fetchExerciseLibrary: () => { library.push(1) },
    fetchCalendarWeeks: async () => {}, fetchAthleteWeekSummaries: () => {},
    showFlash: (msg, type) => { flashes.push({ msg, type }) }, programCopyEnabled: true, setWeeks: () => {},
  }
  return { h: lavProgramHandlinger(args), calls, state, refresh, flashes, library, snoozed: () => snoozed }
}

const pas = { title: 'Pas A', weekday: 1, exercises: [{ name: 'Squat', sets: 3, reps: '5', exercise_order: 0 }] }

test('2812 kopier pas: virker som foer, naar alt lykkes', async () => {
  const f = setup()
  await f.h.copySessionToWeek(pas, 'u2')
  assert.deepEqual(f.state.CopyingSession, [null])
  assert.deepEqual(f.refresh, ['a'])
  assert.equal(f.flashes.length, 0)
})

test('2812 kopier pas: fejl paa selve passet vises, dialogen bliver aaben, intet oprettes', async () => {
  const f = setup(['sessions'])
  await f.h.copySessionToWeek(pas, 'u2')
  assert.equal(f.flashes.length, 1)
  assert.equal(f.flashes[0].type, 'error')
  assert.match(f.flashes[0].msg, /skrivning afvist/)
  assert.equal(f.state.CopyingSession, undefined)
  assert.equal(f.calls.filter(c => c.table === 'exercises').length, 0)
  assert.equal(f.calls.some(c => c.op === 'delete'), false)
})

test('2812 kopier pas: fejl paa oevelserne sletter det nye pas igen (3592) og siger proev igen', async () => {
  const f = setup(['exercises'])
  await f.h.copySessionToWeek(pas, 'u2')
  assert.equal(f.flashes.length, 1)
  assert.equal(f.flashes[0].type, 'error')
  assert.equal(f.flashes[0].msg, 'Passet blev ikke kopieret. Prøv igen.')
  assert.equal(f.state.CopyingSession, undefined, 'dialogen lukkes ikke som ved succes')
  assert.deepEqual(f.refresh, ['a'], 'ugen hentes igen')
  assert.deepEqual(f.calls.filter(c => c.op === 'delete').map(c => c.table), ['sessions'])
})

test('2812 kopier oevelse: succes lukker dialogen, fejl vises og dialogen bliver aaben', async () => {
  const ok = setup()
  await ok.h.copyExerciseToSession({ name: 'Squat', sets: 3 }, 's1')
  assert.deepEqual(ok.state.CopyingExercise, [null])
  assert.equal(ok.flashes.length, 0)
  const f = setup(['exercises'])
  await f.h.copyExerciseToSession({ name: 'Squat', sets: 3 }, 's1')
  assert.equal(f.flashes.length, 1)
  assert.equal(f.flashes[0].type, 'error')
  assert.match(f.flashes[0].msg, /skrivning afvist/)
  assert.equal(f.state.CopyingExercise, undefined)
  assert.deepEqual(f.refresh, [])
})

test('2812 udsaet atlet: fejl saetter staten tilbage og viser fejlen', async () => {
  const f = setup(['athletes'])
  await f.h.snoozeAthlete('a', '2026-12-24')
  assert.equal(f.flashes.length, 1)
  assert.equal(f.flashes[0].type, 'error')
  assert.match(f.flashes[0].msg, /skrivning afvist/)
  assert.equal(f.snoozed().a, '2026-12-01', 'den gamle udsaettelse er tilbage')
})

test('2812 udsaet atlet: succes lader staten staa og viser intet', async () => {
  const f = setup()
  await f.h.snoozeAthlete('a', '2026-12-24')
  assert.equal(f.flashes.length, 0)
  assert.equal(f.snoozed().a, '2026-12-24')
})

test('2812 omdoeb i biblioteket: fejl paa biblioteket stopper og lader formularen staa', async () => {
  const f = setup(['exercise_library'])
  await f.h.updateLibraryExercise('l1')
  assert.equal(f.flashes.length, 1)
  assert.equal(f.flashes[0].type, 'error')
  assert.match(f.flashes[0].msg, /skrivning afvist/)
  assert.equal(f.calls.filter(c => c.table !== 'exercise_library').length, 0, 'ingen af de andre skrivninger koerer')
  assert.equal(f.state.EditingLibraryEx, undefined)
})

for (const tabel of ['exercises', 'personal_records']) {
  test(`2812 omdoeb i biblioteket: fejl paa ${tabel} siger, at navnene er skilt ad`, async () => {
    const f = setup([tabel])
    await f.h.updateLibraryExercise('l1')
    assert.equal(f.flashes.length, 1)
    assert.equal(f.flashes[0].type, 'error')
    assert.match(f.flashes[0].msg, /ikke overalt/)
    assert.equal(f.state.EditingLibraryEx, undefined)
    assert.equal(f.library.length, 1, 'biblioteket hentes igen, saa listen viser det nye navn')
  })
}

test('2812 omdoeb i biblioteket: succes lukker redigeringen', async () => {
  const f = setup()
  await f.h.updateLibraryExercise('l1')
  assert.equal(f.flashes.length, 0)
  assert.deepEqual(f.state.EditingLibraryEx, [null])
  assert.equal(f.calls.length, 3)
})
