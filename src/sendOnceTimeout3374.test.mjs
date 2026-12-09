// ORDRE 3374 (F26): sendOnce hænger ikke for evigt. Falske timere, syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { sendOnce, SEND_TIMEOUT_MS } from './sendOnce.mjs'
import { WRITE_TIMEOUT_MS } from './athleteWriteGuard.js'

test('loftet ligger over skrivevagtens 30 s, så vagtens egen fejlvisning kommer først', () => {
  assert.equal(WRITE_TIMEOUT_MS, 30000)
  assert.ok(SEND_TIMEOUT_MS > WRITE_TIMEOUT_MS)
})

test('et kald, der aldrig svarer, frigiver nøglen efter loftet og giver kalderen en fejl', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const hanging = sendOnce('syntetisk:hang', () => new Promise(() => {}))
  const caught = assert.rejects(hanging, /svarede ikke/)
  await Promise.resolve()
  // Under loftet er knappen stadig låst.
  assert.equal(await sendOnce('syntetisk:hang', async () => true), false)
  t.mock.timers.tick(SEND_TIMEOUT_MS - 1)
  await Promise.resolve()
  assert.equal(await sendOnce('syntetisk:hang', async () => true), false)
  t.mock.timers.tick(1)
  await caught
  assert.equal(await sendOnce('syntetisk:hang', async () => 'igen'), 'igen')
})

test('et svar efter loftet udløser ingen anden afsendelse og rører ikke en ny afsendelse', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let releaseLate
  let writes = 0
  const first = sendOnce('syntetisk:sen', () => new Promise(resolve => { writes++; releaseLate = () => resolve(true) }))
  const caught = assert.rejects(first, /svarede ikke/)
  await Promise.resolve()
  t.mock.timers.tick(SEND_TIMEOUT_MS)
  await caught
  // Ny afsendelse overtager nøglen og hænger.
  let releaseNew
  const second = sendOnce('syntetisk:sen', () => new Promise(resolve => { writes++; releaseNew = () => resolve('ny') }))
  await Promise.resolve()
  releaseLate() // det sene svar fra den første
  await Promise.resolve()
  assert.equal(await sendOnce('syntetisk:sen', async () => true), false, 'den nye afsendelse holder stadig nøglen')
  releaseNew()
  assert.equal(await second, 'ny')
  assert.equal(writes, 2)
})

test('et sent kast efter loftet giver ingen ubehandlet afvisning', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let rejectLate
  const p = sendOnce('syntetisk:sent-kast', () => new Promise((_, reject) => { rejectLate = reject }))
  const caught = assert.rejects(p, /svarede ikke/)
  await Promise.resolve()
  t.mock.timers.tick(SEND_TIMEOUT_MS)
  await caught
  rejectLate(new Error('syntetisk sen netfejl'))
  await new Promise(r => setImmediate(r))
})

test('en vellykket afsendelse efterlader ingen timer, og et kast frigiver nøglen', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  assert.equal(await sendOnce('syntetisk:ok', async () => true), true)
  await assert.rejects(sendOnce('syntetisk:kast', async () => { throw new Error('syntetisk') }), /syntetisk/)
  assert.equal(await sendOnce('syntetisk:kast', async () => true), true)
  t.mock.timers.tick(SEND_TIMEOUT_MS * 2)
})
