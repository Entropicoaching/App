import test from 'node:test'
import assert from 'node:assert/strict'
import { nutritionContracts } from './contracts.mjs'
import { flushMealQueue, readMealQueue, resetMealQueueForTests } from './maaltidKoe.mjs'

// 3202: kontrakten og køen uden React. Rækken bærer telefonens id, så et genforsøg
// aldrig bliver til to rækker; serverfejl giver ingen ring.
const A = 'atlet-syntetisk-3202'
const day = '2026-12-07'

function memoryStorage() {
  const m = new Map()
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }
}

function fakeClient(net) {
  const rows = [], inserts = []
  return { rows, inserts, from() {
    return { insert(value) {
      inserts.push(value)
      const run = async () => {
        if (net.mode === 'off') throw new TypeError('Failed to fetch')
        if (net.mode === 'server') return { data: null, status: 400, error: { code: '22P02', message: 'nej' } }
        if (rows.some(row => row.id === value.id)) return { data: null, error: { code: '23505', message: 'duplicate key' } }
        rows.push({ ...value }); return { data: [{ id: value.id }], error: null }
      }
      return { select: () => run(), then: (res, rej) => run().then(res, rej) }
    } }
  } }
}

function setup() {
  resetMealQueueForTests()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: memoryStorage() })
}

test('3202: uden net ligger rækken i køen; to samtidige sendinger giver én række', async () => {
  setup()
  const net = { mode: 'off' }, client = fakeClient(net), c = nutritionContracts({ client })
  const r = await c.saveWithIdentity({ athlete_id: A, date: day, meal: 'Banan', kcal: 105, protein: 1, carb: 27, fat: 0 })
  assert.equal(r.queued, true); assert.equal(r.ok, false)
  assert.equal(readMealQueue(A).length, 1)
  assert.equal(readMealQueue(A)[0].id, r.clientId)
  net.mode = 'on'
  const [a, b] = await Promise.all([flushMealQueue(A, client), flushMealQueue(A, client)])
  assert.deepEqual(a, b)
  assert.equal(client.rows.length, 1)
  assert.equal(client.rows[0].id, r.clientId)
  // Ny fane (ny modultilstand), samme lager: intet at sende, ingen ny række.
  resetMealQueueForTests()
  await flushMealQueue(A, client)
  assert.equal(client.rows.length, 1)
})

test('3202: serverfejl lægges ikke i kø; en række i køen, som serveren afviser, sendes ikke i ring', async () => {
  setup()
  const net = { mode: 'server' }, client = fakeClient(net), c = nutritionContracts({ client })
  const r = await c.saveWithIdentity({ athlete_id: A, date: day, meal: 'Banan', kcal: 105, protein: 1, carb: 27, fat: 0 })
  assert.equal(r.ok, false); assert.equal(r.queued, undefined)
  assert.equal(readMealQueue(A).length, 0)
  net.mode = 'off'
  await c.saveWithIdentity({ athlete_id: A, date: day, meal: 'Æble', kcal: 80, protein: 0, carb: 20, fat: 0 })
  net.mode = 'server'
  const before = client.inserts.length
  await flushMealQueue(A, client)
  assert.equal(client.inserts.length, before + 1, 'ét forsøg pr. hændelse')
  assert.equal(readMealQueue(A).length, 0, '3471: en afvist række tages ud af køen')
})

test('3202: en række, der landede, men hvis svar gik tabt, bliver ikke dobbelt (23505 tæller som sendt)', async () => {
  setup()
  const net = { mode: 'on' }, client = fakeClient(net)
  let lose = true
  const lossy = { from: t => { const q = client.from(t); return { insert(v) { const inner = q.insert(v)
    return { select: async () => { const res = await inner.select(); if (lose) { lose = false; throw new TypeError('Failed to fetch') } return res } } } } } }
  const r = await nutritionContracts({ client: lossy }).saveWithIdentity({ athlete_id: A, date: day, meal: 'Skyr', kcal: 60, protein: 11, carb: 4, fat: 0 })
  assert.equal(r.queued, true)
  assert.equal(client.rows.length, 1)
  const out = await flushMealQueue(A, client)
  assert.equal(out.sent, 1); assert.equal(out.left, 0)
  assert.equal(client.rows.length, 1)
})

test('3202: Hjems gruppe (queue: false) lægger intet i køen', async () => {
  setup()
  const client = fakeClient({ mode: 'off' })
  const r = await nutritionContracts({ client }).saveWithIdentity({ athlete_id: A, date: day, meal: 'Banan', kcal: 105, protein: 1, carb: 27, fat: 0 }, { queue: false })
  assert.equal(r.ok, false); assert.equal(readMealQueue(A).length, 0)
})
