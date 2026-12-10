import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// Ordre 3743: 0 slettede raekker er ikke en lykket sletning, og ugenumre over int4 afvises i formularen.
// Kun databasegraensen erstattes; syntetiske data i hukommelsen.
const key = Symbol.for('SLET-HALVT-PAS-NUL-3743.database')
const guard = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '../supabase' || specifier === '../supabase.js') return {
      url: 'data:text/javascript,export const supabase = { from(table) { return globalThis[Symbol.for("SLET-HALVT-PAS-NUL-3743.database")].from(table) } }; export const withRetry = fn => fn()',
      shortCircuit: true,
    }
    if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + '.js', context)
    return nextResolve(specifier, context)
  },
})
let lavProgramHandlinger
try { ;({ lavProgramHandlinger } = await import('./programHandlinger.js')) } finally { guard.deregister() }

// nulRaekker: sletningen lykkes uden fejl, men rammer ingen raekker (som en afvisning fra adgangsregler)
function setup({ nulRaekker = false, weekForm = {} } = {}) {
  const db = { sessions: [], exercises: [] }
  const calls = [], flashes = []
  let exFejl = 1
  globalThis[key] = {
    from(table) {
      let op = null, value = null, id = null
      const svar = () => {
        if (op === 'insert' && table === 'sessions') { const row = { ...value, id: 'nyt-pas' }; db.sessions.push(row); return { data: row, error: null } }
        if (op === 'insert' && table === 'exercises') {
          if (exFejl-- > 0) return { data: null, error: { message: 'forbindelsen faldt ud' } }
          db.exercises.push(...[].concat(value)); return { data: null, error: null }
        }
        if (op === 'delete' && table === 'sessions') {
          if (nulRaekker) return { data: [], error: null }
          const slettet = db.sessions.filter(s => s.id === id)
          db.sessions = db.sessions.filter(s => s.id !== id)
          return { data: slettet.map(s => ({ id: s.id })), error: null }
        }
        return { data: { id: 'ny' }, error: null }
      }
      const query = {
        insert(v) { op = 'insert'; value = v; calls.push({ table, op, value: v }); return query },
        delete() { op = 'delete'; return query },
        eq(_k, v) { id = v; return query },
        select() { return query },
        single() { return Promise.resolve(svar()) },
        then(resolve, reject) { return Promise.resolve(svar()).then(resolve, reject) },
      }
      return query
    },
  }
  const h = lavProgramHandlinger({
    setCopyingSession: () => {}, setAddingWeek: () => {}, setEditingWeek: () => {}, setOpenWeekId: () => {}, setWeekForm: () => {},
    weeks: [{ id: 'u1', week_number: 1, sessions: [] }, { id: 'u2', week_number: 2, sessions: db.sessions.map(s => ({ ...s, exercises: [] })) }],
    athleteLogs: [], exerciseLibrary: [], athletes: [{ id: 'a' }], selectedAthlete: { id: 'a' },
    calendarWeeks: {}, blockPlan: [], fetchWeeks: () => {},
    weekForm: { week_number: '', block_name: '', coach_note: '', block_description: '', start_date: '', ...weekForm },
    fetchExerciseLibrary: () => {}, fetchCalendarWeeks: async () => {}, fetchAthleteWeekSummaries: () => {},
    showFlash: (msg, type) => { flashes.push({ msg, type }) }, programCopyEnabled: true, setWeeks: () => {},
  })
  return { h, db, calls, flashes }
}

const pas = { id: 'k1', title: 'Pas A', weekday: 1, exercises: [{ name: 'Squat', sets: 3, reps: '5', exercise_order: 0 }] }

test('3743 sletning af halvt pas der rammer 0 raekker giver en dansk linje om at passet blev staaende', async () => {
  const f = setup({ nulRaekker: true })
  await f.h.copySessionToWeek(pas, 'u2')
  assert.equal(f.flashes.length, 1)
  assert.equal(f.flashes[0].type, 'error')
  assert.match(f.flashes[0].msg, /kun oprettet uden øvelser/)
  assert.equal(f.db.sessions.length, 1, 'passet findes stadig')
})

test('3743 lykkes sletningen (1 raekke), er beskeden stadig den gamle', async () => {
  const f = setup()
  await f.h.copySessionToWeek({ ...pas, id: 'k2' }, 'u2') // eget id: huskede pas er modulglobale
  assert.equal(f.flashes.length, 1)
  assert.equal(f.flashes[0].msg, 'Passet blev ikke kopieret. Prøv igen.')
  assert.equal(f.db.sessions.length, 0)
})

test('3743 ugenummer over 2147483647 afvises med dansk linje, 2147483647 gemmes', async () => {
  for (const week_number of ['2147483648', '99999999999']) {
    const f = setup({ weekForm: { week_number } })
    assert.equal(await f.h.addWeek(), false)
    assert.equal(f.calls.length, 0, 'intet sendes til databasen')
    assert.equal(f.flashes.length, 1)
    assert.match(f.flashes[0].msg, /2147483647/)
    const r = setup({ weekForm: { week_number } })
    assert.equal(await r.h.updateWeek('u1'), false)
    assert.equal(r.calls.length, 0)
  }
  const ok = setup({ weekForm: { week_number: '2147483647' } })
  await ok.h.addWeek()
  assert.equal(ok.calls[0].value.week_number, 2147483647)
})
