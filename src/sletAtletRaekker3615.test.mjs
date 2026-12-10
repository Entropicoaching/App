import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// Ordre 3615: "Slet atlet" melder kun slettet, når en række faktisk blev slettet.
const guard = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '../supabase' || specifier === '../supabase.js') return {
      url: 'data:text/javascript,export const supabase = { from(table) { return globalThis[Symbol.for("SLET-ATLET-3615.database")].from(table) } }; export const withRetry = fn => fn()',
      shortCircuit: true,
    }
    if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + '.js', context)
    return nextResolve(specifier, context)
  },
})
let lavAtletHandlinger
try { ({ lavAtletHandlinger } = await import('./dashboard/atletHandlinger.js')) } finally { guard.deregister() }

function coach(slettede) {
  globalThis[Symbol.for('SLET-ATLET-3615.database')] = {
    from() {
      const query = {}
      for (const op of ['delete', 'eq', 'select']) query[op] = () => query
      query.then = (resolve, reject) => Promise.resolve({ data: slettede, error: null }).then(resolve, reject)
      return query
    },
  }
  const flashes = [], kald = []
  const liste = [{ id: 'a' }, { id: 'b' }]
  const h = lavAtletHandlinger({
    selectedAthlete: { id: 'a' }, session: { user: { id: 'c' } },
    setAthletes: fn => { kald.push(['setAthletes', fn(liste).map(x => x.id)]) },
    setShowDeleteModal: v => { kald.push(['modal', v]) }, setView: v => { kald.push(['view', v]) },
    showFlash: (msg, type) => { flashes.push({ msg, type }) },
  })
  return { h, flashes, kald }
}

test('3615 deleteAthlete: nul slettede rækker giver dansk besked og atleten bliver på listen', async () => {
  const f = coach([])
  await f.h.deleteAthlete()
  assert.deepEqual(f.flashes, [{ msg: 'Atleten blev ikke slettet. Du har ikke ret til det, eller atleten findes ikke mere.', type: 'error' }])
  assert.deepEqual(f.kald.filter(k => k[0] === 'setAthletes'), [])
  assert.deepEqual(f.kald.filter(k => k[0] === 'view'), [])
})

test('3615 deleteAthlete: en slettet række fjerner atleten fra listen', async () => {
  const f = coach([{ id: 'a' }])
  await f.h.deleteAthlete()
  assert.deepEqual(f.flashes, [])
  assert.deepEqual(f.kald, [['setAthletes', ['b']], ['modal', false], ['view', 'list']])
})
