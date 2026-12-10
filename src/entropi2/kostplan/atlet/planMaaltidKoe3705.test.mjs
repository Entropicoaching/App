import test from 'node:test'
import assert from 'node:assert/strict'
import { createTrackedAthleteDay } from './trackerAdapter.mjs'
import { nutritionContracts } from '../../nutrition/contracts.mjs'
import { flushMealQueue, readMealQueue, resetMealQueueForTests } from '../../nutrition/maaltidKoe.mjs'
import { athleteId, date, source } from './day.fixture.mjs'

// 3705: et spist planmåltid, der ligger i telefonens kø (3202), må ikke vælte hele
// dagens kost, når dagen hentes igen. Måltidet står som spist og tæller med i dagens sum.
function memoryStorage() {
  const m = new Map()
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }
}
function server(net) {
  const rows = []
  const client = { from(table) {
    assert.equal(table, 'meal_logs')
    return {
      insert(row) {
        const run = async () => {
          if (net.off) throw new TypeError('Failed to fetch')
          if (rows.some(item => item.id === row.id)) return { data: null, error: { code: '23505', message: 'duplicate key' } }
          rows.push({ ...row }); return { data: [{ id: row.id }], error: null }
        }
        return { select: () => run(), then: (res, rej) => run().then(res, rej) }
      },
      select() {
        const q = { eq() { return q }, gte() { return q }, lte() { return q },
          async order() { return { data: rows.map(row => ({ ...row })), error: null } } }
        return q
      },
    }
  } }
  return { rows, client, contracts: nutritionContracts({ client }) }
}
const open = (s, storage) => createTrackedAthleteDay({ enabled: true, athleteId, date, storage, contracts: s.contracts,
  loadPlan: async () => source().plan })

test('3705: planmåltid i køen; dagen hentes igen og viser måltidet som spist med samme sum', async t => {
  resetMealQueueForTests()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: memoryStorage() })
  const net = { off: true }, s = server(net), storage = memoryStorage()
  const a = open(s, storage); t.after(a.dispose)
  assert.equal(await a.load(), true)
  assert.equal(await a.markEaten('lunch'), true)
  assert.equal(readMealQueue(athleteId).length, 1)
  const kcal = a.snapshot().remaining.kcal
  // Dagen genåbnes, mens måltidet stadig ligger på telefonen.
  const b = open(s, storage); t.after(b.dispose)
  assert.equal(await b.load(), true)
  assert.equal(b.snapshot().phase, 'ready')
  assert.equal(b.snapshot().eatenCount, 1)
  assert.equal(b.snapshot().remaining.kcal, kcal)
  // Intet kan ændres eller slettes på en række, serveren ikke har endnu.
  assert.equal(b.snapshot().meals.find(meal => meal.id === 'lunch').logId, null)
  // Køen sendes; næste hentning bekræfter rækken uden at tælle den to gange.
  net.off = false
  assert.equal((await flushMealQueue(athleteId, s.client)).sent, 1)
  const c = open(s, storage); t.after(c.dispose)
  assert.equal(await c.load(), true)
  assert.equal(c.snapshot().eatenCount, 1)
  assert.equal(c.snapshot().remaining.kcal, kcal)
  assert.equal(s.rows.length, 1)
})
