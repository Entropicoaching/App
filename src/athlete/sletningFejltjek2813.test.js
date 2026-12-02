import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// Ordre 2813: sletning af kostskabelon fjerner kun fra listen, naar sletningen lykkes.
// Kun databasegraensen erstattes; alle kald holdes i hukommelsen.
const key = Symbol.for('SLETNING-FEJLTJEK-2813.database')
const guard = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '../supabase' || specifier === '../supabase.js') return {
      url: 'data:text/javascript,export const supabase = { from(table) { return globalThis[Symbol.for("SLETNING-FEJLTJEK-2813.database")].from(table) } }; export const withRetry = fn => fn()',
      shortCircuit: true,
    }
    if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + '.js', context)
    return nextResolve(specifier, context)
  },
})
let lavKostHandlinger
try { ;({ lavKostHandlinger } = await import('./kostHandlinger.js')) } finally { guard.deregister() }

function setup(fejl) {
  const calls = [], flashes = [], skabeloner = []
  globalThis[key] = {
    from(table) {
      const query = {
        delete() { calls.push({ table, op: 'delete' }); return query },
        eq(kolonne, vaerdi) { calls.push({ table, eq: [kolonne, vaerdi] }); return query },
        then(resolve, reject) { return Promise.resolve({ data: null, error: fejl }).then(resolve, reject) },
      }
      return query
    },
  }
  let liste = [{ id: 't1' }, { id: 't2' }]
  const f = lavKostHandlinger({
    athlete: { id: 'syntetisk' }, historicalMealLogs: [], logs: [], weightLogs: [], customFoods: [], kostDate: '2026-10-25', setMealTemplates: fn => { liste = fn(liste); skabeloner.push(liste) },
    showFlash: (...x) => flashes.push(x),
  })
  return { f, calls, flashes, liste: () => liste }
}

test('2813: skabelon fjernes fra listen, naar sletningen lykkes', async () => {
  const { f, calls, flashes, liste } = setup(null)
  await f.deleteTemplate('t1')
  assert.deepEqual(calls[0], { table: 'meal_templates', op: 'delete' })
  assert.deepEqual(liste(), [{ id: 't2' }])
  assert.deepEqual(flashes, [])
})

test('2813: skabelon bliver i listen og fejlen vises, naar sletningen returnerer error', async () => {
  const { f, flashes, liste } = setup({ message: 'afvist' })
  await f.deleteTemplate('t1')
  assert.deepEqual(liste(), [{ id: 't1' }, { id: 't2' }])
  assert.equal(flashes.length, 1)
  assert.equal(flashes[0][1], 'error')
  assert.match(flashes[0][0], /ikke slettet/)
})
