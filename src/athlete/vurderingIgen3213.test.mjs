// Ordre 3213 (F16 i plan 3181): ventende vurderinger og rekord-rækker prøves
// igen ved synlig fane og hvert 20. sekund, også uden sæt i køen, og en
// vurdering der lægges i køen under en afsendelse, sendes i samme runde.
import test from 'node:test'
import assert from 'node:assert/strict'
await import('./appLog2Fakes.mjs')

globalThis.window = new EventTarget()
globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible' })
Object.defineProperty(globalThis, 'navigator', { configurable: true, writable: true, value: { onLine: true } })

const { lavSaetSkrivning } = await import('./saetSkrivning.js')
const { loadQueuedRatings, loadQueuedRecords, saveQueuedRecord, saveOfflineSet, loadOfflineSets } = await import('../offlineSetQueue.js')

const NET_FEJL = { message: 'Failed to fetch' }
const vent = () => new Promise(resolve => setImmediate(resolve))
async function roligt() { for (let i = 0; i < 20; i++) await vent() }

// Falsk klient: hver kæde svarer, når den afventes. `nede` giver netfejl;
// `holdNaeste` lader det næste kald vente, til testen slipper det.
function klient() {
  const net = { nede: false, kald: [], holdt: null }
  const client = { from(table) {
    const op = { table, kind: 'select', values: null, filters: {} }
    const chain = {
      select() { return chain }, limit() { return chain },
      eq(k, v) { op.filters[k] = v; return chain },
      update(v) { op.kind = 'update'; op.values = v; return chain },
      insert(v) { op.kind = 'insert'; op.values = v; return chain },
      delete() { op.kind = 'delete'; return chain },
      then(res, rej) {
        const svar = async () => {
          if (net.holdt) { const h = net.holdt; net.holdt = null; await h.promise }
          if (net.nede) return { data: null, error: NET_FEJL }
          if (op.kind !== 'select') net.kald.push(op)
          return { data: [], error: null }
        }
        return svar().then(res, rej)
      },
    }
    return chain
  } }
  net.holdNaeste = () => { let slip; const promise = new Promise(r => { slip = r }); net.holdt = { promise }; return slip }
  return { net, client }
}

// Lager med nøgler (readStoredSession læser dem) og en gemt, syntetisk session.
function lager({ logget = true } = {}) {
  const storage = {}
  Object.defineProperties(storage, {
    getItem: { value: key => Object.hasOwn(storage, key) ? storage[key] : null },
    setItem: { value: (key, value) => { storage[key] = String(value) } },
    removeItem: { value: key => { delete storage[key] } },
  })
  if (logget) storage['sb-syntetisk-auth-token'] = JSON.stringify({ user: { id: 'syntetisk' }, refresh_token: 'syntetisk' })
  return storage
}

function opsaet(t, athleteId, valg) {
  const storage = lager(valg)
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, writable: true, value: storage })
  t.after(() => { if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor); else delete globalThis.localStorage })
  t.mock.timers.enable({ apis: ['setInterval'] })
  const { net, client } = klient()
  const handlers = () => lavSaetSkrivning({
    allWeeks: [], athlete: { id: athleteId }, currentWeek: null, exerciseLogs: [], feedbackInputs: {},
    logInputs: {}, setAllWeeks: () => {}, setExerciseLogs: () => {}, setLogInputs: () => {},
    setLastLoggedSet: () => {}, setRestPause: () => {}, setPendingSyncCount: () => {}, setPendingSessionAction: () => {},
    setSetConfirm: () => {}, setWriteRef: { current: {} }, showFlash: () => {},
    fetchExerciseLogs: () => {}, fetchPastLogs: () => {}, setPrToast: () => {}, setPrToastFading: () => {},
    guardWrite: () => client,
  })
  return { net, handlers }
}

const updates = (net, sessionId) => net.kald.filter(k => k.table === 'sessions' && k.kind === 'update' && k.filters.id === sessionId)
const synlig = () => globalThis.document.dispatchEvent(new Event('visibilitychange'))

test('vurdering alene: fejler, ingen sæt i køen, sendes ved næste runde', async t => {
  const { net, handlers } = opsaet(t, 'vi-a1')
  net.nede = true
  assert.equal(await handlers().saveFeedback('s-a1', { rating: 4 }), true)
  await roligt()
  assert.deepEqual(Object.keys(loadQueuedRatings('vi-a1')), ['s-a1'])
  assert.deepEqual(loadOfflineSets('vi-a1'), {})
  net.nede = false
  t.mock.timers.tick(20000)
  await roligt()
  assert.equal(updates(net, 's-a1').length, 1)
  assert.deepEqual(updates(net, 's-a1')[0].values, { athlete_rating: 4, athlete_comment: null })
  assert.deepEqual(loadQueuedRatings('vi-a1'), {})
  t.mock.timers.tick(20000)
  await roligt()
})

test('vurdering alene: synlig fane sender den', async t => {
  const { net, handlers } = opsaet(t, 'vi-a2')
  net.nede = true
  await handlers().saveFeedback('s-a2', { rating: 3, comment: 'tungt' })
  await roligt()
  net.nede = false
  synlig()
  await roligt()
  assert.equal(updates(net, 's-a2').length, 1)
  assert.deepEqual(loadQueuedRatings('vi-a2'), {})
  t.mock.timers.tick(20000)
  await roligt()
})

test('rekord alene: ligger i køen ved app-start, sendes igen uden sæt', async t => {
  const { net, handlers } = opsaet(t, 'vi-r1')
  saveQueuedRecord('vi-r1', { exercise_name: 'Squat', weight: 100, reps: 5 })
  net.nede = true
  await handlers().flushOfflineSets()
  await roligt()
  assert.equal(Object.keys(loadQueuedRecords('vi-r1')).length, 1)
  net.nede = false
  t.mock.timers.tick(20000)
  await roligt()
  const inserts = net.kald.filter(k => k.table === 'personal_records' && k.kind === 'insert')
  assert.equal(inserts.length, 1)
  assert.deepEqual(inserts[0].values, { athlete_id: 'vi-r1', exercise_name: 'Squat', weight: 100, reps: 5 })
  assert.deepEqual(loadQueuedRecords('vi-r1'), {})
  t.mock.timers.tick(20000)
  await roligt()
})

test('sammen med sæt: sæt, vurdering og rekord sendes hver én gang', async t => {
  const { net, handlers } = opsaet(t, 'vi-s1')
  saveOfflineSet('vi-s1', 'ex-1_1', { exerciseId: 'ex-1', setNumber: 1, op: 'delete', clientId: 'c-1' })
  saveQueuedRecord('vi-s1', { exercise_name: 'Bænk', weight: 80, reps: 3 })
  net.nede = true
  await handlers().saveFeedback('s-s1', { rating: 5 })
  await roligt()
  net.nede = false
  await handlers().flushOfflineSets()
  await roligt()
  synlig()
  t.mock.timers.tick(20000)
  await roligt()
  t.mock.timers.tick(20000)
  await roligt()
  assert.equal(updates(net, 's-s1').length, 1)
  assert.equal(net.kald.filter(k => k.table === 'personal_records').length, 1)
  assert.equal(net.kald.filter(k => k.table === 'exercise_logs' && k.kind === 'delete').length, 1)
  assert.deepEqual(loadOfflineSets('vi-s1'), {})
  assert.deepEqual(loadQueuedRatings('vi-s1'), {})
  assert.deepEqual(loadQueuedRecords('vi-s1'), {})
})

test('ingen dobbelt sending: vurdering lagt under en afsendelse sendes i samme runde, én gang', async t => {
  const { net, handlers } = opsaet(t, 'vi-d1')
  const slip = net.holdNaeste()
  await handlers().saveFeedback('s-d1', { rating: 4 })
  await handlers().saveFeedback('s-d2', { rating: 2 })
  synlig()
  await roligt()
  slip()
  await roligt()
  assert.equal(updates(net, 's-d1').length, 1)
  assert.equal(updates(net, 's-d2').length, 1)
  assert.deepEqual(loadQueuedRatings('vi-d1'), {})
  synlig()
  t.mock.timers.tick(20000)
  await roligt()
  t.mock.timers.tick(20000)
  await roligt()
  assert.equal(net.kald.length, 2)
})

test('uden login stopper genforsøget: intet sendes fra et gammelt pas', async t => {
  const { net, handlers } = opsaet(t, 'vi-u1', { logget: false })
  net.nede = true
  await handlers().saveFeedback('s-u1', { rating: 4 })
  await roligt()
  net.nede = false
  t.mock.timers.tick(20000)
  synlig()
  await roligt()
  assert.equal(net.kald.length, 0)
  assert.deepEqual(Object.keys(loadQueuedRatings('vi-u1')), ['s-u1'])
})
