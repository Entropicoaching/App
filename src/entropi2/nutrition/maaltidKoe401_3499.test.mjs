import test from 'node:test'
import assert from 'node:assert/strict'
import { flushMealQueue, isRejection, queueMeal, readMealQueue, readRejectedMeals, resetMealQueueForTests } from './maaltidKoe.mjs'

// 3499: kun varige afvisninger (400, 409, 422) tager måltidet ud af køen. Et udløbet login (401)
// eller en kort serverfejl med kode bliver i køen. Svaret har samme form som supabase-js:
// status på svaret, ikke på fejlen.
const A = 'atlet-syntetisk-3499'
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
  return { from: () => ({ insert(value) {
    const run = async () => {
      if (net.mode === 'off') throw new TypeError('Failed to fetch')
      if (net.mode === 'svar') return { data: null, status: net.status, statusText: '', error: { code: net.code, message: 'fejl', details: null, hint: null } }
      return { data: [{ id: value.id }], status: 201, error: null }
    }
    return { select: () => run(), then: (res, rej) => run().then(res, rej) }
  } }) }
}
const row = n => ({ id: 'id-3499-' + n, athlete_id: A, date: day, meal: 'Skyr', kcal: 1, protein: 1, carb: 1, fat: 1 })

async function flushWith(status, code) {
  setup()
  const net = { mode: 'off' }, c = client(net)
  queueMeal(c, row(1))
  Object.assign(net, { mode: 'svar', status, code })
  return flushMealQueue(A, c)
}

const stays = [
  [401, 'PGRST301', 'udløbet login'],
  [401, 'PGRST303', 'login uden gyldig signatur'],
  [403, '42501', 'adgang nægtet'],
  [408, '', 'tidsgrænse'],
  [429, '', 'for mange forsøg'],
  [500, 'XX000', 'intern serverfejl med kode'],
  [502, '', 'gateway'],
  [503, 'PGRST002', 'skemacache ikke klar'],
  [504, '57014', 'forespørgsel afbrudt'],
]
for (const [status, code, why] of stays) {
  test(`3499: ${status} ${code || '(ingen kode)'} (${why}) bliver i køen og meldes ikke afvist`, async () => {
    const r = await flushWith(status, code)
    assert.equal(r.left, 1)
    assert.deepEqual(r.rejected, [])
    assert.deepEqual(readRejectedMeals(A), [])
    assert.equal(readMealQueue(A).length, 1)
  })
}

const removed = [
  [400, '22P02', 'ugyldig værdi'],
  [409, '23503', 'fremmednøgle'],
  [422, 'PGRST204', 'ukendt kolonne'],
]
for (const [status, code, why] of removed) {
  test(`3499: ${status} ${code} (${why}) tages ud af køen og meldes afvist`, async () => {
    const r = await flushWith(status, code)
    assert.equal(r.left, 0)
    assert.deepEqual(r.rejected, ['Skyr'])
    assert.deepEqual(readRejectedMeals(A), ['Skyr'])
  })
}

test('3499: uden status afgør koden; kun Postgres-klasse 22 og 23 er varige', () => {
  assert.equal(isRejection({ code: 'PGRST301', message: 'JWT expired' }), false)
  assert.equal(isRejection({ code: '57014', message: 'canceling statement' }), false)
  assert.equal(isRejection({ code: '42501', message: 'rls' }), false)
  assert.equal(isRejection({ code: '', message: 'nede' }), false)
  assert.equal(isRejection({ code: '22P02', message: 'invalid input' }), true)
  assert.equal(isRejection({ code: '23502', message: 'not null' }), true)
  assert.equal(isRejection({ code: '23503', message: 'fk' }, 503), false, 'status på svaret går forud for koden')
  assert.equal(isRejection(new TypeError('Failed to fetch')), false)
})
