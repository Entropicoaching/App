// Ordre 3469 (3445 fund 7, 3456 fund 2): en genafspillet sletning rammer rækken,
// også når den kun har et server-id, og "Spring over" på den direkte vej (lageret
// kan ikke tage sættet) siger fra, når skrivningen fejler. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
await import('./appLog2Fakes.mjs')

globalThis.window = new EventTarget()
globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible' })
Object.defineProperty(globalThis, 'navigator', { configurable: true, writable: true, value: { onLine: true } })

const { lavSaetSkrivning } = await import('./saetSkrivning.js')
const { saveOfflineSet, loadOfflineSets } = await import('../offlineSetQueue.js')

const NET_FEJL = { message: 'Failed to fetch' }
const vent = () => new Promise(resolve => setImmediate(resolve))
async function roligt() { for (let i = 0; i < 20; i++) await vent() }

// Falsk klient med rækker i hukommelsen. delete() fjerner de rækker, alle filtre
// passer på, og giver dem kun tilbage, når .select() er kaldt (som PostgREST).
function klient(raekker) {
  const net = { nede: false, kald: [], raekker }
  const client = { from(table) {
    const op = { table, kind: 'select', values: null, filters: {}, returner: false }
    const chain = {
      select() { if (op.kind !== 'select') op.returner = true; return chain },
      limit() { return chain }, single() { return chain },
      eq(k, v) { op.filters[k] = v; return chain },
      update(v) { op.kind = 'update'; op.values = v; return chain },
      insert(v) { op.kind = 'insert'; op.values = v; return chain },
      delete() { op.kind = 'delete'; return chain },
      then(res, rej) {
        const svar = async () => {
          if (net.nede) return { data: null, error: NET_FEJL }
          const passer = r => Object.entries(op.filters).every(([k, v]) => r[k] === v)
          if (op.kind === 'select' && net.opslagFejler) return { data: null, error: { code: '57014', message: 'syntetisk' } }
          if (op.kind === 'select') return { data: net.raekker.filter(passer).map(r => ({ id: r.id, logged_at: r.logged_at })), error: null }
          net.kald.push(op)
          if (op.kind === 'delete' && op.filters.id === net.sletFejlerPaaId) return { data: null, error: { code: '57014', message: 'syntetisk' } }
          if (op.kind === 'delete') {
            const ramt = net.raekker.filter(passer)
            net.raekker = net.raekker.filter(r => !passer(r))
            return { data: op.returner ? ramt.map(r => ({ id: r.id })) : null, error: null }
          }
          return { data: null, error: null }
        }
        return svar().then(res, rej)
      },
    }
    return chain
  } }
  return { net, client }
}

function lager({ spaerret = false } = {}) {
  const storage = {}
  Object.defineProperties(storage, {
    getItem: { value: key => Object.hasOwn(storage, key) ? storage[key] : null },
    setItem: { value: (key, value) => { if (spaerret) throw new Error('QuotaExceededError'); storage[key] = String(value) } },
    removeItem: { value: key => { delete storage[key] } },
  })
  storage['sb-syntetisk-auth-token'] = JSON.stringify({ user: { id: 'syntetisk' }, refresh_token: 'syntetisk' })
  return storage
}

function opsaet(t, athleteId, { raekker = [], exerciseLogs = [], spaerret = false } = {}) {
  const storage = lager({ spaerret })
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, writable: true, value: storage })
  t.after(() => { if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor); else delete globalThis.localStorage })
  t.mock.timers.enable({ apis: ['setInterval'] })
  const { net, client } = klient(raekker)
  const flash = []
  let logs = exerciseLogs
  const handlers = () => lavSaetSkrivning({
    allWeeks: [], athlete: { id: athleteId }, currentWeek: null, exerciseLogs: logs, feedbackInputs: {},
    logInputs: {}, setAllWeeks: () => {}, setExerciseLogs: f => { logs = typeof f === 'function' ? f(logs) : f }, setLogInputs: () => {},
    setLastLoggedSet: () => {}, setRestPause: () => {}, setPendingSyncCount: () => {}, setPendingSessionAction: () => {},
    setSetConfirm: () => {}, setWriteRef: { current: {} }, showFlash: (tekst, type) => flash.push({ tekst, type }),
    fetchExerciseLogs: () => {}, fetchPastLogs: () => {}, setPrToast: () => {}, setPrToastFading: () => {},
    guardWrite: () => client,
  })
  return { net, handlers, flash, logs: () => logs }
}

const raekke = (id, athlete_id, exercise_id, set_number) => ({ id, athlete_id, exercise_id, set_number, logged_at: '2026-12-01T10:00:00.000Z' })

test('genafspillet sletning: rækken har kun server-id, den slettes, og intet andet', async t => {
  const { net, handlers } = opsaet(t, 'gs-a1', { raekker: [
    raekke('srv-1', 'gs-a1', 'ex-1', 1),
    raekke('srv-2', 'gs-a1', 'ex-1', 2),
    raekke('srv-3', 'gs-andet', 'ex-1', 1),
  ] })
  // Sletningen blev lagt i køen med sættets klient-id; serveren gav rækken et andet id.
  saveOfflineSet('gs-a1', 'ex-1_1', { exerciseId: 'ex-1', setNumber: 1, op: 'delete', clientId: 'klient-1', payload: null })
  await handlers().flushOfflineSets()
  await roligt()
  assert.deepEqual(net.raekker.map(r => r.id).sort(), ['srv-2', 'srv-3'])
  assert.deepEqual(loadOfflineSets('gs-a1'), {})
})

test('genafspillet sletning: rækken har klient-id, kun den ene sletning sendes', async t => {
  const { net, handlers } = opsaet(t, 'gs-a2', { raekker: [
    raekke('klient-2', 'gs-a2', 'ex-2', 1),
    raekke('srv-4', 'gs-a2', 'ex-2', 2),
  ] })
  saveOfflineSet('gs-a2', 'ex-2_1', { exerciseId: 'ex-2', setNumber: 1, op: 'delete', clientId: 'klient-2', payload: null })
  await handlers().flushOfflineSets()
  await roligt()
  assert.deepEqual(net.raekker.map(r => r.id), ['srv-4'])
  assert.equal(net.kald.filter(k => k.kind === 'delete').length, 1)
  assert.deepEqual(loadOfflineSets('gs-a2'), {})
})

test('genafspillet sletning: ingen række hos serveren, intet slettes, posten forsvinder', async t => {
  const { net, handlers } = opsaet(t, 'gs-a3', { raekker: [raekke('srv-5', 'gs-a3', 'ex-3', 2)] })
  saveOfflineSet('gs-a3', 'ex-3_1', { exerciseId: 'ex-3', setNumber: 1, op: 'delete', clientId: 'klient-3', payload: null })
  await handlers().flushOfflineSets()
  await roligt()
  assert.deepEqual(net.raekker.map(r => r.id), ['srv-5'])
  assert.deepEqual(loadOfflineSets('gs-a3'), {})
})

test('genafspillet sletning: fejlet opslag lader sletningen blive i køen', async t => {
  const { net, handlers } = opsaet(t, 'gs-a4', { raekker: [raekke('srv-6', 'gs-a4', 'ex-7', 1)] })
  net.opslagFejler = true
  saveOfflineSet('gs-a4', 'ex-7_1', { exerciseId: 'ex-7', setNumber: 1, op: 'delete', clientId: 'klient-4', payload: null })
  await handlers().flushOfflineSets()
  await roligt()
  assert.deepEqual(net.raekker.map(r => r.id), ['srv-6'])
  assert.equal(loadOfflineSets('gs-a4')['ex-7_1']?.op, 'delete')
})

test('genafspillet sletning: fejl i sletningen paa rækkens eget id lader posten blive i køen', async t => {
  const { net, handlers } = opsaet(t, 'gs-a5', { raekker: [raekke('srv-8', 'gs-a5', 'ex-8', 1)] })
  net.sletFejlerPaaId = 'srv-8'
  saveOfflineSet('gs-a5', 'ex-8_1', { exerciseId: 'ex-8', setNumber: 1, op: 'delete', clientId: 'klient-5', payload: null })
  await handlers().flushOfflineSets()
  await roligt()
  assert.deepEqual(net.raekker.map(r => r.id), ['srv-8'])
  assert.equal(loadOfflineSets('gs-a5')['ex-8_1']?.op, 'delete')
})

test('skipSet direkte vej: fejlet skrivning giver false og en fejlbesked', async t => {
  const { net, handlers, flash, logs } = opsaet(t, 'gs-b1', { spaerret: true })
  net.nede = true
  const svar = await handlers().skipSet('ex-4', 1, '8')
  assert.equal(svar, false)
  assert.equal(flash.at(-1)?.type, 'error')
  assert.deepEqual(logs(), [])
})

test('skipExercise direkte vej: fejlet skrivning giver false og en fejlbesked', async t => {
  const { net, handlers, flash, logs } = opsaet(t, 'gs-b2', { spaerret: true })
  net.nede = true
  const svar = await handlers().skipExercise({ id: 'ex-5', sets: 2, intensity: 'RPE 8' })
  assert.equal(svar, false)
  assert.equal(flash.at(-1)?.type, 'error')
  assert.deepEqual(logs(), [])
})

test('skipSet direkte vej: lykket skrivning giver ikke false', async t => {
  const { net, handlers, flash } = opsaet(t, 'gs-b3', { spaerret: true })
  const svar = await handlers().skipSet('ex-6', 1, '8')
  assert.notEqual(svar, false)
  assert.equal(flash.length, 0)
  assert.equal(net.kald.filter(k => k.kind === 'insert').length, 1)
})
