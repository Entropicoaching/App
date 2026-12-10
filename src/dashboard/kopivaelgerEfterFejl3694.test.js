import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'

// Ordre 3694: kopivaelgeren efter fejl. Kun databasegraensen erstattes, som i 2812.
const key = Symbol.for('KOPIVAELGER-3694.database')
const guard = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '../supabase' || specifier === '../supabase.js') return {
      url: 'data:text/javascript,export const supabase = { from(table) { return globalThis[Symbol.for("KOPIVAELGER-3694.database")].from(table) } }; export const withRetry = fn => fn()',
      shortCircuit: true,
    }
    if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + '.js', context)
    return nextResolve(specifier, context)
  },
})
let lavProgramHandlinger
try { ;({ lavProgramHandlinger } = await import('./programHandlinger.js')) } finally { guard.deregister() }

const program = readFileSync(new URL('ProgramTab.jsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n')
const vaelger = program.slice(program.indexOf('aria-label={`Kopiér ${session.title} til uge`}'))
const vaelgerTag = vaelger.slice(0, vaelger.indexOf('</select>'))

test('3694 kopivaelger: valget nulstilles efter hvert forsoeg, saa samme uge kan vaelges igen', () => {
  assert.match(vaelgerTag, /\n\s+value=""\n/, 'vaelgeren er styret og viser altid pladsholderen')
  assert.doesNotMatch(vaelgerTag, /defaultValue/, 'ustyret vaelger bliver staaende paa den fejlede uge')
  assert.match(vaelgerTag, /copySessionToWeek\(session, e\.target\.value\)/, 'hvert valg sender et nyt kald')
})

function setup(failTable) {
  const flashes = [], calls = []
  globalThis[key] = {
    from(table) {
      const fejl = table === failTable ? { message: 'row-level security violation' } : null
      const query = {
        insert() { calls.push(table); return query },
        select() { return query },
        delete() { return { eq: () => Promise.resolve({ error: null }) } },
        single() { return Promise.resolve({ data: fejl ? null : { id: 'ny-pas' }, error: fejl }) },
        then(resolve, reject) { return Promise.resolve({ data: null, error: fejl }).then(resolve, reject) },
      }
      return query
    },
  }
  return { flashes, calls }
}
const pas = { title: 'Pas A', weekday: 1, exercises: [{ name: 'Squat', sets: 3, reps: '5', exercise_order: 0 }] }

test('3694 kopi af pas fejler: dansk besked uden raa fejltekst, og nyt forsoeg sender nyt kald', async () => {
  for (const tabel of ['sessions', 'exercises']) {
    const f = setup(tabel)
    const h = lavProgramHandlinger({
      setCopyingSession: () => {}, weeks: [{ id: 'u2', week_number: 2, sessions: [] }], athleteLogs: [], athletes: [{ id: 'a' }],
      selectedAthlete: { id: 'a' }, calendarWeeks: {}, blockPlan: [], fetchWeeks: () => {}, fetchCalendarWeeks: async () => {},
      fetchAthleteWeekSummaries: () => {}, setWeeks: () => {}, showFlash: (msg, type) => f.flashes.push({ msg, type }),
      programCopyEnabled: true, coachTabCleanup: true,
    })
    await h.copySessionToWeek(pas, 'u2')
    await h.copySessionToWeek(pas, 'u2')
    assert.equal(f.flashes.length, 2, `${tabel}: besked hver gang`)
    for (const { msg, type } of f.flashes) {
      assert.equal(type, 'error')
      assert.doesNotMatch(msg, /row-level|security|violation/i, `${tabel}: ingen engelsk fejltekst`)
      assert.match(msg, /Prøv igen|Tjek ugen/)
    }
    assert.equal(f.calls.filter(c => c === 'sessions').length, 2, `${tabel}: to kald paa passet`)
  }
})
