import test from 'node:test'
import assert from 'node:assert/strict'
import { nutritionContracts } from './contracts.mjs'
import { flushMealQueue, readMealQueue, resetMealQueueForTests } from './maaltidKoe.mjs'

// 3817 (3747 punkt 5): et måltid landede, men svaret gik tabt, så rækken lå også i telefonens kø.
// Fjernede atleten det, sendte næste flush samme id igen, og måltidet kom tilbage i dagens sum.
// Kun syntetiske data; klienten er en lille falsk meal_logs-tabel.
const A = 'atlet-syntetisk-3817', day = '2026-12-10'

function memoryStorage() {
  const m = new Map()
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }
}

function fakeDb(net) {
  const rows = []
  return { rows, from() {
    return {
      insert(value) {
        const run = async () => {
          if (rows.some(row => row.id === value.id)) return { data: null, error: { code: '23505', message: 'duplicate key' } }
          rows.push({ ...value })
          if (net.loseInsertReply) throw new TypeError('Failed to fetch')
          return { data: [{ id: value.id }], error: null }
        }
        return { select: () => run(), then: (res, rej) => run().then(res, rej) }
      },
      delete() {
        const where = {}
        const chain = { eq(k, v) { where[k] = v; return chain }, async select() {
          if (net.off) throw new TypeError('Failed to fetch')
          const hit = rows.filter(r => Object.entries(where).every(([k, v]) => r[k] === v))
          for (const r of hit) rows.splice(rows.indexOf(r), 1)
          return { data: hit.map(r => ({ id: r.id })), error: null }
        } }
        return chain
      },
    }
  } }
}

function setup() {
  resetMealQueueForTests()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: memoryStorage() })
}

test('3817: et fjernet måltid, der også lå i køen, kommer ikke igen ved næste flush', async () => {
  setup()
  const net = { loseInsertReply: true }, db = fakeDb(net), c = nutritionContracts({ client: db })
  const r = await c.saveWithIdentity({ athlete_id: A, date: day, meal: 'Syntetisk snack', kcal: 300, protein: 10, carb: 30, fat: 10 })
  assert.equal(r.queued, true)
  assert.equal(db.rows.length, 1, 'indsættelsen landede trods tabt svar')
  net.loseInsertReply = false
  assert.equal(await c.remove({ id: r.clientId, athlete_id: A, date: day }), true)
  assert.equal(db.rows.length, 0)
  assert.deepEqual(readMealQueue(A), [], 'køen bærer ikke længere det fjernede id')
  await flushMealQueue(A, db)
  assert.equal(db.rows.length, 0, 'måltidet genopstår ikke')
})

test('3817: fjernes rækken, mens en sending er i gang, indsættes den ikke bagefter', async () => {
  setup()
  const net = { loseInsertReply: true }, db = fakeDb(net), c = nutritionContracts({ client: db })
  const a = await c.saveWithIdentity({ athlete_id: A, date: day, meal: 'Syntetisk a', kcal: 100, protein: 5, carb: 10, fat: 2 })
  const b = await c.saveWithIdentity({ athlete_id: A, date: day, meal: 'Syntetisk b', kcal: 200, protein: 5, carb: 10, fat: 2 })
  net.loseInsertReply = false
  db.rows.length = 0
  // Sendingen er startet med begge i køen; atleten fjerner b, før dens tur kommer.
  const sending = flushMealQueue(A, db)
  assert.equal(await c.remove({ id: b.clientId, athlete_id: A, date: day }), false, 'b var ikke på serveren endnu')
  await sending
  assert.deepEqual(db.rows.map(row => row.id), [a.clientId])
})
