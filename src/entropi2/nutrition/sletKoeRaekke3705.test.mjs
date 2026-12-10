import test from 'node:test'
import assert from 'node:assert/strict'
import { nutritionContracts } from './contracts.mjs'
import { flushMealQueue, readMealQueue, resetMealQueueForTests } from './maaltidKoe.mjs'

// 3705: et måltid, der landede på serveren, men hvis svar gik tabt, ligger også i
// telefonens kø. Sletter atleten det, må næste sending af køen ikke genskabe det.
const A = 'atlet-syntetisk-3705'
const day = '2026-12-09'

function memoryStorage() {
  const m = new Map()
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }
}

function fakeClient(net) {
  const rows = []
  return { rows, from() {
    return {
      insert(value) {
        const run = async () => {
          if (rows.some(row => row.id === value.id)) return { data: null, error: { code: '23505', message: 'duplicate key' } }
          rows.push({ ...value })
          // Rækken landede, men svaret nåede ikke telefonen.
          if (net.mode === 'lost') throw new TypeError('Failed to fetch')
          return { data: [{ id: value.id }], error: null }
        }
        return { select: () => run(), then: (res, rej) => run().then(res, rej) }
      },
      delete() {
        const where = {}
        const chain = {
          eq(field, value) { where[field] = value; return chain },
          async select() {
            const hit = rows.filter(row => Object.entries(where).every(([f, v]) => row[f] === v))
            for (const row of hit) rows.splice(rows.indexOf(row), 1)
            return { data: hit.map(row => ({ id: row.id })), error: null }
          },
        }
        return chain
      },
    }
  } }
}

function setup() {
  resetMealQueueForTests()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: memoryStorage() })
}

test('3705: slettet måltid fra køen kommer ikke igen, når køen sendes', async () => {
  setup()
  const net = { mode: 'lost' }, client = fakeClient(net), c = nutritionContracts({ client })
  const r = await c.saveWithIdentity({ athlete_id: A, date: day, meal: 'Syntetisk havregrød', kcal: 350, protein: 12, carb: 55, fat: 8 })
  assert.equal(r.queued, true)
  assert.equal(client.rows.length, 1)
  assert.equal(readMealQueue(A).length, 1)
  net.mode = 'on'
  // Dagbogen har hentet rækken fra serveren; atleten sletter den.
  assert.equal(await c.remove({ id: r.clientId, athlete_id: A, date: day }), true)
  assert.equal(client.rows.length, 0)
  assert.equal(readMealQueue(A).length, 0)
  const sendt = await flushMealQueue(A, client)
  assert.equal(sendt.sent, 0)
  assert.equal(client.rows.length, 0)
})

test('3705: mislykket sletning lader køen være', async () => {
  setup()
  const net = { mode: 'lost' }, client = fakeClient(net), c = nutritionContracts({ client })
  const r = await c.saveWithIdentity({ athlete_id: A, date: day, meal: 'Syntetisk æble', kcal: 80, protein: 0, carb: 20, fat: 0 })
  assert.equal(r.queued, true)
  net.mode = 'on'
  // Forkert dato rammer ingen række: intet slettes, og køen bevares.
  assert.equal(await c.remove({ id: r.clientId, athlete_id: A, date: '2026-12-08' }), false)
  assert.equal(readMealQueue(A).length, 1)
  assert.equal(client.rows.length, 1)
})
