// Ordre 3198: F10 genforsøget ved åbning kan ikke overhale et manuelt Send med en ældre version,
// og F32 "Slet kladde" fjerner et ventende Send, så en tom kladde ikke står som ikke sendt.
import test from 'node:test'
import assert from 'node:assert/strict'
import { clearPendingSend, loadSendStatus, saveSendStatus, sendOgHusk, sendOnce } from './weeklySend.mjs'

const ATLET = 'synthetic-athlete-3198', MANDAG = '2026-12-07'
const draft = energy => ({ sleep: '', energy, stress: '', pain: '', comment: '' })
const memory = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) } }

// Klient, hvor første UPDATE er langsom (dårligt net ved åbning), og senere er hurtige.
function slowFirstClient() {
  const row = { energy: null }
  const log = []
  let n = 0
  const from = () => {
    const q = {
      update(fields) { q.fields = fields; return q },
      eq() { return q },
      select() {
        const wait = n++ === 0 ? 40 : 1
        return new Promise(resolve => setTimeout(() => {
          row.energy = q.fields.energy
          log.push(q.fields.energy)
          resolve({ data: [{ sent_at: new Date(Date.UTC(2026, 11, 7, 12, 0, n)).toISOString() }], error: null })
        }, wait))
      },
    }
    return q
  }
  return { client: { from }, row, log }
}

test('sendOnce kører opgaver med samme nøgle én ad gangen og i rækkefølge', async () => {
  const order = []
  const a = sendOnce('k', () => new Promise(r => setTimeout(() => { order.push('a'); r('a') }, 20)))
  const b = sendOnce('k', async () => { order.push('b'); return 'b' })
  const other = sendOnce('andet', async () => { order.push('andet'); return 'andet' })
  assert.deepEqual(await Promise.all([a, b, other]), ['a', 'b', 'andet'])
  assert.deepEqual(order, ['andet', 'a', 'b'])
  const failed = sendOnce('k', async () => { throw new Error('net') })
  await assert.rejects(failed)
  assert.equal(await sendOnce('k', async () => 'efter fejl'), 'efter fejl')
})

test('F10: langsomt genforsøg med gammel kladde lander ikke efter et manuelt Send', async () => {
  const storage = memory()
  const { client, row, log } = slowFirstClient()
  saveSendStatus(ATLET, MANDAG, { state: 'pending' }, storage)
  let saved = draft('2')
  // Genforsøget ved åbning starter først; atleten retter til 4 og trykker Send, mens det er i luften.
  const retry = sendOgHusk({ client: async () => client, athleteId: ATLET, weekStart: MANDAG, draft: () => saved, storage, onlyIfPending: true })
  saved = draft('4')
  const manual = sendOgHusk({ client: async () => client, athleteId: ATLET, weekStart: MANDAG, draft: draft('4'), storage })
  const [r1, r2] = await Promise.all([retry, manual])
  assert.equal(r1.state, 'sent'); assert.equal(r2.state, 'sent')
  assert.equal(row.energy, 4, 'den nyeste version vinder')
  assert.equal(log.at(-1), 4)
  assert.equal(loadSendStatus(ATLET, MANDAG, storage).state, 'sent')
})

test('F10: genforsøg i kø efter et Send, der nåede frem, springes over', async () => {
  const storage = memory()
  const { client, log } = slowFirstClient()
  saveSendStatus(ATLET, MANDAG, { state: 'pending' }, storage)
  const manual = sendOgHusk({ client: async () => client, athleteId: ATLET, weekStart: MANDAG, draft: draft('5'), storage })
  const retry = sendOgHusk({ client: async () => client, athleteId: ATLET, weekStart: MANDAG, draft: () => draft('1'), storage, onlyIfPending: true })
  assert.equal((await manual).state, 'sent')
  assert.equal((await retry).state, 'skipped')
  assert.deepEqual(log, [5])
})

test('F10: genforsøg uden gemt kladde sender intet', async () => {
  const storage = memory()
  const { client, log } = slowFirstClient()
  saveSendStatus(ATLET, MANDAG, { state: 'pending' }, storage)
  const result = await sendOgHusk({ client: async () => client, athleteId: ATLET, weekStart: MANDAG, draft: () => null, storage, onlyIfPending: true })
  assert.equal(result.state, 'skipped')
  assert.deepEqual(log, [])
})

test('F32: Slet kladde fjerner kun et ventende Send', () => {
  const storage = memory()
  saveSendStatus(ATLET, MANDAG, { state: 'pending' }, storage)
  assert.equal(clearPendingSend(ATLET, MANDAG, storage), true)
  assert.equal(loadSendStatus(ATLET, MANDAG, storage), null)
  saveSendStatus(ATLET, MANDAG, { state: 'sent', at: '2026-12-07T12:00:00.000Z' }, storage)
  assert.equal(clearPendingSend(ATLET, MANDAG, storage), false)
  assert.equal(loadSendStatus(ATLET, MANDAG, storage).state, 'sent')
})
