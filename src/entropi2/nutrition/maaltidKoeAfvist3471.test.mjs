import test from 'node:test'
import assert from 'node:assert/strict'
import { nutritionContracts } from './contracts.mjs'
import { clearRejectedMeals, flushMealQueue, queueMeal, queueDayDone, readMealQueue, readRejectedMeals, resetMealQueueForTests } from './maaltidKoe.mjs'

// 3471: en række, serveren afviser, hænger ikke i køen; en fuld kø siger nej i stedet for at kappe lydløst.
const A = 'atlet-syntetisk-3471'
const day = '2026-12-09'

function memoryStorage() {
  const m = new Map()
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }
}
function setup() {
  resetMealQueueForTests()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: memoryStorage() })
}
function client(net) {
  const inserts = []
  return { inserts, from: () => ({ insert(value) {
    inserts.push(value)
    const run = async () => {
      if (net.mode === 'off') throw new TypeError('Failed to fetch')
      if (net.mode === 'afvis') return { data: null, status: 400, error: { code: '22P02', message: 'nej' } }
      if (net.mode === 'status') return { data: null, status: 503, error: { code: 'PGRST002', message: 'nede' } }
      return { data: [{ id: value.id }], error: null }
    }
    return { select: () => run(), then: (res, rej) => run().then(res, rej) }
  } }) }
}
const row = (n, meal = 'Banan') => ({ id: 'id-3471-' + String(n).padStart(4, '0'), athlete_id: A, date: day, meal, kcal: 1, protein: 1, carb: 1, fat: 1 })

test('3471: en afvist række tages ud af køen, og beskeden gemmes én gang; rækken bagved sendes', async () => {
  setup()
  const net = { mode: 'off' }, c = client(net)
  queueMeal(c, row(1, 'Banan')); queueMeal(c, row(2, 'Skyr'))
  net.mode = 'afvis'
  const r = await flushMealQueue(A, c)
  assert.deepEqual(r.rejected, ['Banan', 'Skyr'])
  assert.equal(r.left, 0)
  assert.deepEqual(readRejectedMeals(A), ['Banan', 'Skyr'])
  clearRejectedMeals(A)
  assert.deepEqual(readRejectedMeals(A), [])
  const again = await flushMealQueue(A, c)
  assert.equal(again.rejected.length, 0)
})

test('3471: 5xx bliver i køen og meldes ikke afvist', async () => {
  setup()
  const net = { mode: 'status' }, c = client(net)
  queueMeal(c, row(1))
  const r = await flushMealQueue(A, c)
  assert.equal(r.left, 1); assert.deepEqual(r.rejected, [])
})

test('3471: fuld kø siger nej til det nyeste måltid, og intet kappes lydløst', async () => {
  setup()
  const net = { mode: 'off' }, c = client(net)
  for (let i = 0; i < 100; i++) assert.equal(queueMeal(c, row(i)), true)
  assert.equal(queueMeal(c, row(500, 'Nyeste')), false)
  assert.equal(queueDayDone(c, A, day, new Date().toISOString()), false)
  assert.equal(readMealQueue(A).length, 100)
  const res = await nutritionContracts({ client: c }).saveWithIdentity({ athlete_id: A, date: day, meal: 'Nyeste', kcal: 1, protein: 1, carb: 1, fat: 1 })
  assert.equal(res.queued, undefined); assert.equal(res.ok, false)
})

test('3530: afviste navne læses fra lageret én gang; en ny montering læser hukommelsen', async () => {
  setup()
  const storage = globalThis.localStorage, get = storage.getItem
  let reads = 0
  storage.getItem = k => { if (k.startsWith('entropi_rejected_meals:')) reads++; return get(k) }
  const net = { mode: 'off' }, c = client(net)
  queueMeal(c, row(1, 'Banan'))
  net.mode = 'afvis'
  await flushMealQueue(A, c)
  const first = reads
  assert.deepEqual(readRejectedMeals(A), ['Banan']); assert.deepEqual(readRejectedMeals(A), ['Banan'])
  assert.equal(reads, first)
  clearRejectedMeals(A)
  assert.deepEqual(readRejectedMeals(A), []); assert.equal(reads, first)
  assert.equal(get('entropi_rejected_meals:' + A), null)
})
