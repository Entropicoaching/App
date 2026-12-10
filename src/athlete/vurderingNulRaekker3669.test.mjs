// Ordre 3669 (fund 2 i plan 3645): et svar uden rækker på vurderingens update
// (RLS afviser stille, passet er slettet) tæller ikke som gemt. Vurderingen
// ryddes ikke bare af køen; den lægges til side med én dansk besked, og de
// senere vurderinger sendes. En rigtig gemt række rydder køposten som før.
import test from 'node:test'
import assert from 'node:assert/strict'
await import('./appLog2Fakes.mjs')

globalThis.window = new EventTarget()
globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible' })
Object.defineProperty(globalThis, 'navigator', { configurable: true, writable: true, value: { onLine: true } })

const { lavSaetSkrivning } = await import('./saetSkrivning.js')
const { loadQueuedRatings, saveQueuedRating, loadParkedRatings } = await import('../offlineSetQueue.js')

const vent = () => new Promise(resolve => setImmediate(resolve))
async function roligt() { for (let i = 0; i < 20; i++) await vent() }

// Falsk klient: `tomme` er pas-id'er, hvor update svarer [] uden fejl (RLS).
function klient() {
  const net = { kald: [], tomme: new Set() }
  const client = { from(table) {
    const op = { table, kind: 'select', values: null, filters: {}, valgt: false }
    const chain = {
      select() { if (op.kind !== 'select') op.valgt = true; return chain }, limit() { return chain },
      eq(k, v) { op.filters[k] = v; return chain },
      update(v) { op.kind = 'update'; op.values = v; return chain },
      insert(v) { op.kind = 'insert'; op.values = v; return chain },
      delete() { op.kind = 'delete'; return chain },
      then(res, rej) {
        const svar = async () => {
          if (op.kind !== 'select') net.kald.push(op)
          if (op.kind === 'update' && !net.tomme.has(op.filters.id)) return { data: [{ id: op.filters.id }], error: null }
          return { data: [], error: null }
        }
        return svar().then(res, rej)
      },
    }
    return chain
  } }
  return { net, client }
}

function lager() {
  const storage = {}
  Object.defineProperties(storage, {
    getItem: { value: key => Object.hasOwn(storage, key) ? storage[key] : null },
    setItem: { value: (key, value) => { storage[key] = String(value) } },
    removeItem: { value: key => { delete storage[key] } },
  })
  storage['sb-syntetisk-auth-token'] = JSON.stringify({ user: { id: 'syntetisk' }, refresh_token: 'syntetisk' })
  return storage
}

function opsaet(t, athleteId) {
  const storage = lager()
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, writable: true, value: storage })
  t.after(() => { if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor); else delete globalThis.localStorage })
  t.mock.timers.enable({ apis: ['setInterval'] })
  const { net, client } = klient()
  const beskeder = []
  const handlers = () => lavSaetSkrivning({
    allWeeks: [], athlete: { id: athleteId }, currentWeek: null, exerciseLogs: [], feedbackInputs: {},
    logInputs: {}, setAllWeeks: () => {}, setExerciseLogs: () => {}, setLogInputs: () => {},
    setLastLoggedSet: () => {}, setRestPause: () => {}, setPendingSyncCount: () => {}, setPendingSessionAction: () => {},
    setSetConfirm: () => {}, setWriteRef: { current: {} }, showFlash: (tekst, art) => beskeder.push({ tekst, art }),
    fetchExerciseLogs: () => {}, fetchPastLogs: () => {}, setPrToast: () => {}, setPrToastFading: () => {},
    guardWrite: () => client,
  })
  return { net, handlers, beskeder }
}

const updates = (net, sessionId) => net.kald.filter(k => k.table === 'sessions' && k.kind === 'update' && k.filters.id === sessionId)

test('svar uden rækker rydder ikke vurderingen væk; dansk besked, de næste sendes', async t => {
  const { net, handlers, beskeder } = opsaet(t, 'vn-1')
  saveQueuedRating('vn-1', 's-tom', { rating: 2, comment: 'tungt' })
  saveQueuedRating('vn-1', 's-god', { rating: 5 })
  net.tomme.add('s-tom')
  await handlers().flushOfflineSets()
  await roligt()
  assert.equal(updates(net, 's-tom').length, 1)
  assert.equal(updates(net, 's-tom')[0].valgt, true, 'update skal bede om rækkerne (.select)')
  assert.equal(updates(net, 's-god').length, 1)
  assert.deepEqual(loadQueuedRatings('vn-1'), {})
  assert.equal(loadParkedRatings('vn-1')['s-tom']?.rating, 2)
  assert.equal(loadParkedRatings('vn-1')['s-tom']?.comment, 'tungt')
  assert.equal(beskeder.length, 1)
  assert.equal(beskeder[0].art, 'error')
  assert.match(beskeder[0].tekst, /vurdering/i)
  // Næste runde prøver den ikke igen og viser ingen ny besked.
  t.mock.timers.tick(20000)
  await roligt()
  assert.equal(updates(net, 's-tom').length, 1)
  assert.equal(beskeder.length, 1)
})

test('gemt række rydder køposten uden besked', async t => {
  const { net, handlers, beskeder } = opsaet(t, 'vn-2')
  saveQueuedRating('vn-2', 's-a', { rating: 4 })
  await handlers().flushOfflineSets()
  await roligt()
  assert.equal(updates(net, 's-a').length, 1)
  assert.deepEqual(loadQueuedRatings('vn-2'), {})
  assert.deepEqual(loadParkedRatings('vn-2'), {})
  assert.equal(beskeder.length, 0)
  t.mock.timers.tick(20000)
  await roligt()
})

test('saveFeedback med svar uden rækker: vurderingen ligger stadig lokalt', async t => {
  const { net, handlers, beskeder } = opsaet(t, 'vn-3')
  net.tomme.add('s-f')
  assert.equal(await handlers().saveFeedback('s-f', { rating: 3 }), true)
  await roligt()
  assert.equal(updates(net, 's-f').length, 1)
  const tilbage = loadQueuedRatings('vn-3')['s-f'] || loadParkedRatings('vn-3')['s-f']
  assert.equal(tilbage?.rating, 3)
  assert.equal(beskeder.length, 1)
  t.mock.timers.tick(20000)
  await roligt()
})
