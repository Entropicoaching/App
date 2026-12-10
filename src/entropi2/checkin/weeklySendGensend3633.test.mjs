// Ordre 3633 (3606 TJEK F6): gensend af en uge, coachen allerede har, skriver ikke "pending" oven på "sent".
// Fejler gensendet, står ugen stadig som sendt, og rettelsen prøves igen ved næste åbning.
import test from 'node:test'
import assert from 'node:assert/strict'
import { clearPendingSend, loadSendStatus, saveSendStatus, sendOgHusk } from './weeklySend.mjs'

const ATLET = 'synthetic-athlete-3633', MANDAG = '2026-12-07', FOER = '2026-12-07T10:00:00.000Z'
const draft = energy => ({ sleep: '', energy, stress: '', pain: '', comment: '' })
const memory = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) } }

// Klient, hvis svar styres udefra; status læses, mens kaldet er i luften.
function heldClient(answer, storage) {
  const seen = []
  const from = () => {
    const q = { update() { return q }, insert() { return q }, eq() { return q },
      select() { seen.push(loadSendStatus(ATLET, MANDAG, storage)); return Promise.resolve(answer()) } }
    return q
  }
  return { client: { from }, seen }
}
const sendt = () => ({ data: [{ sent_at: '2026-12-08T09:00:00.000Z' }], error: null })
const netfejl = () => ({ data: null, error: { code: '08006', message: 'net' } })

test('gensend: ugen står som sendt, mens det nye Send er i luften', async () => {
  const storage = memory()
  saveSendStatus(ATLET, MANDAG, { state: 'sent', at: FOER }, storage)
  const { client, seen } = heldClient(sendt, storage)
  const result = await sendOgHusk({ client: async () => client, athleteId: ATLET, weekStart: MANDAG, draft: draft('4'), storage })
  assert.equal(result.state, 'sent')
  assert.ok(seen.length > 0)
  for (const status of seen) assert.equal(status.state, 'sent', 'aldrig afventer for en uge, coachen har')
  assert.deepEqual(loadSendStatus(ATLET, MANDAG, storage), { state: 'sent', at: '2026-12-08T09:00:00.000Z' })
})

test('fejlet gensend: ugen står stadig som sendt, og rettelsen prøves igen ved åbning', async () => {
  const storage = memory()
  saveSendStatus(ATLET, MANDAG, { state: 'sent', at: FOER }, storage)
  const failing = heldClient(netfejl, storage)
  const result = await sendOgHusk({ client: async () => failing.client, athleteId: ATLET, weekStart: MANDAG, draft: draft('4'), storage })
  assert.equal(result.state, 'error')
  const status = loadSendStatus(ATLET, MANDAG, storage)
  assert.equal(status.state, 'sent')
  assert.equal(status.at, FOER)
  assert.equal(status.resend, true)
  // Genforsøget ved åbning sender rettelsen, og mærket forsvinder.
  const ok = heldClient(sendt, storage)
  const retry = await sendOgHusk({ client: async () => ok.client, athleteId: ATLET, weekStart: MANDAG, draft: () => draft('4'), storage, onlyIfPending: true })
  assert.equal(retry.state, 'sent')
  assert.deepEqual(loadSendStatus(ATLET, MANDAG, storage), { state: 'sent', at: '2026-12-08T09:00:00.000Z' })
  // Uden noget ventende springer genforsøget over.
  const skipped = await sendOgHusk({ client: async () => ok.client, athleteId: ATLET, weekStart: MANDAG, draft: () => draft('5'), storage, onlyIfPending: true })
  assert.equal(skipped.state, 'skipped')
})

test('gensend med tom kladde eller uden tabel sletter ikke den sendte status', async () => {
  for (const [answer, d] of [[sendt, draft('')], [() => ({ data: null, error: { code: '42P01' } }), draft('3')]]) {
    const storage = memory()
    saveSendStatus(ATLET, MANDAG, { state: 'sent', at: FOER }, storage)
    const { client } = heldClient(answer, storage)
    await sendOgHusk({ client: async () => client, athleteId: ATLET, weekStart: MANDAG, draft: d, storage })
    assert.deepEqual(loadSendStatus(ATLET, MANDAG, storage), { state: 'sent', at: FOER })
  }
})

test('Slet kladde fjerner kun gensend-mærket; ugen står som sendt', () => {
  const storage = memory()
  saveSendStatus(ATLET, MANDAG, { state: 'sent', at: FOER, resend: true }, storage)
  assert.equal(clearPendingSend(ATLET, MANDAG, storage), true)
  assert.deepEqual(loadSendStatus(ATLET, MANDAG, storage), { state: 'sent', at: FOER })
  assert.equal(clearPendingSend(ATLET, MANDAG, storage), false)
})

test('første Send uden tidligere status er uændret: pending i luften, sent efter', async () => {
  const storage = memory()
  const { client, seen } = heldClient(sendt, storage)
  await sendOgHusk({ client: async () => client, athleteId: ATLET, weekStart: MANDAG, draft: draft('2'), storage })
  assert.equal(seen[0].state, 'pending')
  assert.equal(loadSendStatus(ATLET, MANDAG, storage).state, 'sent')
  const failStorage = memory()
  const failing = heldClient(netfejl, failStorage)
  await sendOgHusk({ client: async () => failing.client, athleteId: ATLET, weekStart: MANDAG, draft: draft('2'), storage: failStorage })
  assert.deepEqual(loadSendStatus(ATLET, MANDAG, failStorage), { state: 'pending' })
})
