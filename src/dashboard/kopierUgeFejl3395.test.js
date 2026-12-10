import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// Ordre 3395: den gamle kopiering af en uge (programCopyEnabled er ikke true) siger fra,
// naar uge, pas eller oevelse ikke kan skrives. Kun databasegraensen erstattes.
const key = Symbol.for('KOPIER-UGE-3395.database')
const guard = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '../supabase' || specifier === '../supabase.js') return {
      url: 'data:text/javascript,export const supabase = { from(table) { return globalThis[Symbol.for("KOPIER-UGE-3395.database")].from(table) } }; export const withRetry = fn => fn()',
      shortCircuit: true,
    }
    if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + '.js', context)
    return nextResolve(specifier, context)
  },
})
let lavProgramHandlinger
try { ;({ lavProgramHandlinger } = await import('./programHandlinger.js')) } finally { guard.deregister() }

// fejlVedKald: { tabel: n } betyder at n. skrivning (fra 1) til tabellen fejler
function setup(fejlVedKald = {}) {
  const calls = [], flashes = [], refresh = [], aaben = [], copying = []
  const taeller = {}
  globalThis[key] = {
    from(table) {
      taeller[table] = (taeller[table] || 0) + 1
      const fejl = fejlVedKald[table] === taeller[table] ? { message: 'skrivning afvist' } : null
      const query = {
        insert(value) { calls.push({ table, value }); return query },
        select() { return query },
        single() { return Promise.resolve({ data: fejl ? null : { id: `ny-${table}-${taeller[table]}` }, error: fejl }) },
        then(resolve, reject) { return Promise.resolve({ data: null, error: fejl }).then(resolve, reject) },
      }
      return query
    },
  }
  const uge = {
    id: 'u1', week_number: 1, block_name: 'Blok', sessions: [
      { title: 'Pas A', session_order: 0, weekday: 1, exercises: [{ name: 'Ovelse 1', exercise_order: 0 }, { name: 'Ovelse 2', exercise_order: 1 }] },
      { title: 'Pas B', session_order: 1, weekday: 3, exercises: [{ name: 'Ovelse 3', exercise_order: 0 }] },
    ],
  }
  const h = lavProgramHandlinger({
    weeks: [uge], selectedAthlete: { id: 'a' }, athletes: [{ id: 'a' }], athleteLogs: [], blockPlan: [],
    fetchWeeks: id => { refresh.push(id) }, showFlash: (msg, type) => { flashes.push({ msg, type }) },
    setOpenWeekId: id => { aaben.push(id) }, setCopyingWeek: v => { copying.push(v) }, setWeeks: () => {},
    programCopyEnabled: false,
  })
  return { h, calls, flashes, refresh, aaben, copying }
}

test('3395 kopier uge: succes kopierer alt og viser ingen fejl', async () => {
  const f = setup()
  await f.h.copyWeek('u1')
  assert.equal(f.flashes.length, 0)
  assert.deepEqual(f.calls.map(c => c.table), ['weeks', 'sessions', 'exercises', 'exercises', 'sessions', 'exercises'])
  assert.deepEqual(f.refresh, ['a'])
  assert.equal(f.aaben.length, 1)
})

test('3395 kopier uge: fejl paa ugen stopper foer pas oprettes', async () => {
  const f = setup({ weeks: 1 })
  await f.h.copyWeek('u1')
  assert.equal(f.flashes.length, 1)
  assert.equal(f.flashes[0].type, 'error')
  assert.match(f.flashes[0].msg, /skrivning afvist/)
  assert.deepEqual(f.calls.map(c => c.table), ['weeks'])
  assert.equal(f.aaben.length, 0)
  assert.deepEqual(f.copying, [true, false], 'knappen laases op igen')
})

test('3395 kopier uge: fejl paa foerste pas stopper og opretter ingen oevelser', async () => {
  const f = setup({ sessions: 1 })
  await f.h.copyWeek('u1')
  assert.equal(f.flashes.length, 1)
  assert.match(f.flashes[0].msg, /skrivning afvist/)
  assert.deepEqual(f.calls.map(c => c.table), ['weeks', 'sessions'])
  assert.deepEqual(f.refresh, ['a'], 'den nye uge hentes, saa den ses')
  assert.equal(f.aaben.length, 0)
})

test('3395 kopier uge: fejl midt i kopien (anden oevelse) stopper og viser fejlen', async () => {
  const f = setup({ exercises: 2 })
  await f.h.copyWeek('u1')
  assert.equal(f.flashes.length, 1)
  assert.equal(f.flashes[0].type, 'error')
  assert.match(f.flashes[0].msg, /skrivning afvist/)
  assert.deepEqual(f.calls.map(c => c.table), ['weeks', 'sessions', 'exercises', 'exercises'], 'andet pas rammes ikke')
  assert.deepEqual(f.refresh, ['a'])
  assert.equal(f.aaben.length, 0, 'ugen aabnes ikke som ved succes')
  assert.deepEqual(f.copying, [true, false])
})

test('3395 kopier uge: fejl paa andet pas stopper efter det foerste', async () => {
  const f = setup({ sessions: 2 })
  await f.h.copyWeek('u1')
  assert.equal(f.flashes.length, 1)
  assert.deepEqual(f.calls.map(c => c.table), ['weeks', 'sessions', 'exercises', 'exercises', 'sessions'])
})
