// Ordre 3613 (fund 3 i plan 3579): en vurdering, serveren altid afviser (fejl
// med kode, nettet virker), lægges til side med én dansk besked, og de senere
// vurderinger i køen sendes. En netfejl lader stadig køen ligge til næste runde.
import test from 'node:test'
import assert from 'node:assert/strict'
await import('./appLog2Fakes.mjs')

globalThis.window = new EventTarget()
globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible' })
Object.defineProperty(globalThis, 'navigator', { configurable: true, writable: true, value: { onLine: true } })

const { lavSaetSkrivning } = await import('./saetSkrivning.js')
const { loadQueuedRatings, saveQueuedRating, clearQueuedRatingIfSame, loadParkedRatings } = await import('../offlineSetQueue.js')

const NET_FEJL = { message: 'Failed to fetch' }
const AFVIST = { code: '22P02', message: 'invalid input syntax for type uuid' }
const vent = () => new Promise(resolve => setImmediate(resolve))
async function roligt() { for (let i = 0; i < 20; i++) await vent() }

// Falsk klient: `afvis` er pas-id'er, serveren altid afviser; `nede` giver netfejl.
function klient() {
  const net = { nede: false, kald: [], afvis: new Set() }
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
          if (net.nede) return { data: null, error: NET_FEJL }
          if (op.kind !== 'select') net.kald.push(op)
          if (net.afvis.has(op.filters.id)) return { data: null, error: AFVIST }
          // Ordre 3669: et gemt update svarer med rækken (.select('id')).
          if (op.kind === 'update') return { data: [{ id: op.filters.id }], error: null }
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

test('afvist vurdering forrest i køen stopper ikke de senere', async t => {
  const { net, handlers, beskeder } = opsaet(t, 'va-1')
  saveQueuedRating('va-1', 's-afvist', { rating: 2 })
  saveQueuedRating('va-1', 's-god', { rating: 5, comment: 'let' })
  net.afvis.add('s-afvist')
  await handlers().flushOfflineSets()
  await roligt()
  assert.equal(updates(net, 's-god').length, 1)
  assert.deepEqual(updates(net, 's-god')[0].values, { athlete_rating: 5, athlete_comment: 'let' })
  assert.deepEqual(loadQueuedRatings('va-1'), {})
  assert.equal(loadParkedRatings('va-1')['s-afvist']?.rating, 2)
  assert.equal(loadParkedRatings('va-1')['s-afvist']?.reason, '22P02')
  assert.equal(beskeder.length, 1)
  assert.equal(beskeder[0].art, 'error')
  assert.match(beskeder[0].tekst, /vurdering/i)
  // Næste runde prøver ikke den afviste igen og viser ingen ny besked.
  t.mock.timers.tick(20000)
  await roligt()
  assert.equal(updates(net, 's-afvist').length, 1)
  assert.equal(beskeder.length, 1)
})

test('to afviste i samme runde giver én besked', async t => {
  const { net, handlers, beskeder } = opsaet(t, 'va-2')
  saveQueuedRating('va-2', 's-a', { rating: 1 })
  saveQueuedRating('va-2', 's-b', { rating: 3 })
  saveQueuedRating('va-2', 's-c', { rating: 4 })
  net.afvis.add('s-a'); net.afvis.add('s-b')
  await handlers().flushOfflineSets()
  await roligt()
  assert.equal(updates(net, 's-c').length, 1)
  assert.deepEqual(Object.keys(loadParkedRatings('va-2')).sort(), ['s-a', 's-b'])
  assert.equal(beskeder.length, 1)
  // Tom kø: næste tik stopper modulets timer (som i vurderingIgen3213).
  t.mock.timers.tick(20000)
  await roligt()
})

test('netfejl lægger intet til side; køen venter til næste runde', async t => {
  const { net, handlers, beskeder } = opsaet(t, 'va-3')
  saveQueuedRating('va-3', 's-x', { rating: 4 })
  net.nede = true
  await handlers().flushOfflineSets()
  await roligt()
  assert.deepEqual(Object.keys(loadQueuedRatings('va-3')), ['s-x'])
  assert.deepEqual(loadParkedRatings('va-3'), {})
  assert.equal(beskeder.length, 0)
  net.nede = false
  t.mock.timers.tick(20000)
  await roligt()
  assert.equal(updates(net, 's-x').length, 1)
  assert.deepEqual(loadQueuedRatings('va-3'), {})
})

for (const [kode, hvad] of [['PGRST301', 'udløbet login'], ['42501', 'manglende rettighed'], ['PGRST002', 'database nede']]) {
  test(`${hvad} (${kode}) lægges ikke til side`, async t => {
    const id = `va-${kode}`
    const { net, handlers, beskeder } = opsaet(t, id)
    saveQueuedRating(id, 's-j', { rating: 3 })
    net.afvis = { has: () => true }
    AFVIST.code = kode
    t.after(() => { AFVIST.code = '22P02' })
    await handlers().flushOfflineSets()
    await roligt()
    assert.deepEqual(Object.keys(loadQueuedRatings(id)), ['s-j'])
    assert.deepEqual(loadParkedRatings(id), {})
    assert.equal(beskeder.length, 0)
    clearQueuedRatingIfSame(id, 's-j', { rating: 3 })
    t.mock.timers.tick(20000)
    await roligt()
  })
}
