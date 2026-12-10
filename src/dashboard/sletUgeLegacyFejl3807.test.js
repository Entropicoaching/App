import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// Ordre 3807: den levende ugesletning (DEFAULT_PROGRAM_COPY=false -> deleteWeekLegacy) læste ikke
// { error }. Afviste serveren sletningen, lukkede ugen sig og dukkede op igen uden besked.
// Kun databasegrænsen erstattes; alle kald holdes i hukommelsen.
const key = Symbol.for('SLET-UGE-3807.database')
const guard = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '../supabase' || specifier === '../supabase.js') return {
      url: 'data:text/javascript,export const supabase = { from(table) { return globalThis[Symbol.for("SLET-UGE-3807.database")].from(table) } }; export const withRetry = fn => fn()',
      shortCircuit: true,
    }
    if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + '.js', context)
    return nextResolve(specifier, context)
  },
})
let lavProgramHandlinger
try { ;({ lavProgramHandlinger } = await import('./programHandlinger.js')) } finally { guard.deregister() }

function setup(fejl) {
  const calls = [], flashes = [], refresh = [], openWeek = []
  let confirm = null
  globalThis[key] = {
    from(table) {
      const query = {
        delete() { calls.push({ table, op: 'delete' }); return query },
        eq() { return query },
        then(resolve, reject) { return Promise.resolve({ data: null, error: fejl }).then(resolve, reject) },
      }
      return query
    },
  }
  const h = lavProgramHandlinger({
    askConfirm: (msg, fn) => { confirm = fn },
    weeks: [{ id: 'u1', week_number: 3, sessions: [] }], openWeekId: 'u1', setOpenWeekId: v => openWeek.push(v),
    selectedAthlete: { id: 'a' }, athletes: [{ id: 'a' }], fetchWeeks: id => { refresh.push(id) },
    showFlash: (msg, type) => { flashes.push({ msg, type }) },
  })
  return { h, calls, flashes, refresh, openWeek, run: () => confirm() }
}

test('3807 slet uge (levende vej): afvist sletning siges højt, og ugen bliver åben', async () => {
  const f = setup({ message: 'sletning afvist' })
  f.h.deleteWeek('u1')
  await f.run()
  assert.deepEqual(f.calls, [{ table: 'weeks', op: 'delete' }])
  assert.equal(f.flashes.length, 1)
  assert.equal(f.flashes[0].type, 'error')
  assert.match(f.flashes[0].msg, /Uge 3 blev ikke slettet/)
  assert.deepEqual(f.openWeek, [], 'den åbne uge lukkes ikke')
  assert.deepEqual(f.refresh, ['a'])
})

test('3807 slet uge (levende vej): lykkes som før, uden besked', async () => {
  const f = setup(null)
  f.h.deleteWeek('u1')
  await f.run()
  assert.equal(f.flashes.length, 0)
  assert.deepEqual(f.openWeek, [null])
  assert.deepEqual(f.refresh, ['a'])
})
