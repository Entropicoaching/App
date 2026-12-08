// Ordre 3372 (fund F18 i plan 3181): passets vurdering på Hjem lægges i saveFeedbacks kø ved netfejl
// og sendes én gang, når der er net igen. Afviser serveren (4xx), lægges intet i køen. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
await import('../../athlete/appLog2Fakes.mjs')

globalThis.window = new EventTarget()
globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible' })
Object.defineProperty(globalThis, 'navigator', { configurable: true, writable: true, value: { onLine: true } })

const { writeSessionRating, VURDERING_I_KOE } = await import('./homeSessionRating.mjs')
const { lavSaetSkrivning } = await import('../../athlete/saetSkrivning.js')
const { loadQueuedRatings, saveQueuedRating } = await import('../../offlineSetQueue.js')
const { createSessionRating } = await import('../session/afslut/sessionRatingDom.mjs')
const { mountSession } = await import('../session/sessionView.mjs')
const { lavVurdering } = await import('../enkel/enkelVurdering.mjs')
const { dom, button } = await import('../session/a11y-dom.mjs')

const vent = () => new Promise(resolve => setImmediate(resolve))
async function roligt() { for (let i = 0; i < 20; i++) await vent() }

// Falsk klient: `svar` styrer næste svar ('net', 'kast', '403', 'tom' eller ok). Lykkede skrivninger tælles.
function klient() {
  const net = { svar: 'ok', kald: [] }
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
          if (net.svar === 'kast') throw new TypeError('Failed to fetch')
          if (net.svar === 'net') return { data: null, error: { message: 'TypeError: Failed to fetch', code: '' }, status: 0 }
          if (net.svar === '403') return { data: null, error: { message: 'permission denied', code: '42501' }, status: 403 }
          if (net.svar === 'tom') return { data: [], error: null, status: 200 }
          if (op.kind !== 'select') net.kald.push(op)
          return { data: op.kind === 'update' ? [{ id: op.filters.id }] : [], error: null, status: 200 }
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
  // Samme afsender som AthleteView: flushOfflineSets ved 'online', 'entropi:forbindelse' og app-åbning.
  const handlers = () => lavSaetSkrivning({
    allWeeks: [], athlete: { id: athleteId }, currentWeek: null, exerciseLogs: [], feedbackInputs: {},
    logInputs: {}, setAllWeeks: () => {}, setExerciseLogs: () => {}, setLogInputs: () => {},
    setLastLoggedSet: () => {}, setRestPause: () => {}, setPendingSyncCount: () => {}, setPendingSessionAction: () => {},
    setSetConfirm: () => {}, setWriteRef: { current: {} }, showFlash: () => {},
    fetchExerciseLogs: () => {}, fetchPastLogs: () => {}, setPrToast: () => {}, setPrToastFading: () => {},
    guardWrite: () => client,
  })
  return { net, client, handlers }
}

const updates = (net, sessionId) => net.kald.filter(k => k.table === 'sessions' && k.kind === 'update' && k.filters.id === sessionId)

test('netfejl: vurderingen lægges i køen og næste online sender den én gang', async t => {
  const { net, client, handlers } = opsaet(t, 'pk-a1')
  net.svar = 'net'
  assert.equal(await writeSessionRating({ sessionId: 's-a1', rating: 4, comment: ' tungt ', client, athleteId: 'pk-a1' }), VURDERING_I_KOE)
  assert.deepEqual(Object.keys(loadQueuedRatings('pk-a1')), ['s-a1'])
  assert.equal(loadQueuedRatings('pk-a1')['s-a1'].comment, 'tungt')
  net.svar = 'ok'
  handlers().flushOfflineSets()
  await roligt()
  assert.equal(updates(net, 's-a1').length, 1)
  assert.deepEqual(updates(net, 's-a1')[0].values, { athlete_rating: 4, athlete_comment: 'tungt' })
  assert.deepEqual(loadQueuedRatings('pk-a1'), {})
  handlers().flushOfflineSets()
  t.mock.timers.tick(20000)
  await roligt()
  assert.equal(updates(net, 's-a1').length, 1, 'ingen dublet')
})

test('netfejl som kastet fejl (klient eller import fejler) lægges også i køen', async t => {
  const { net, client } = opsaet(t, 'pk-a2')
  net.svar = 'kast'
  assert.equal(await writeSessionRating({ sessionId: 's-a2', rating: 2, client, athleteId: 'pk-a2' }), VURDERING_I_KOE)
  assert.deepEqual(loadQueuedRatings('pk-a2')['s-a2'].rating, 2)
})

test('samme pas to gange offline giver én post i køen og én afsendelse', async t => {
  const { net, client, handlers } = opsaet(t, 'pk-a3')
  net.svar = 'net'
  await writeSessionRating({ sessionId: 's-a3', rating: 3, client, athleteId: 'pk-a3' })
  await writeSessionRating({ sessionId: 's-a3', rating: 5, comment: 'bedre', client, athleteId: 'pk-a3' })
  assert.deepEqual(Object.keys(loadQueuedRatings('pk-a3')), ['s-a3'])
  net.svar = 'ok'
  handlers().flushOfflineSets()
  await roligt()
  assert.equal(updates(net, 's-a3').length, 1)
  assert.deepEqual(updates(net, 's-a3')[0].values, { athlete_rating: 5, athlete_comment: 'bedre' })
})

test('4xx og 0 rækker: ingen kø, svaret er false som før', async t => {
  const { net, client } = opsaet(t, 'pk-a4')
  net.svar = '403'
  assert.equal(await writeSessionRating({ sessionId: 's-a4', rating: 4, client, athleteId: 'pk-a4' }), false)
  net.svar = 'tom'
  assert.equal(await writeSessionRating({ sessionId: 's-a4', rating: 4, client, athleteId: 'pk-a4' }), false)
  assert.deepEqual(loadQueuedRatings('pk-a4'), {})
})

test('uden athleteId lægges intet i køen (gammel adfærd)', async t => {
  const { net, client } = opsaet(t, 'pk-a5')
  net.svar = 'net'
  assert.equal(await writeSessionRating({ sessionId: 's-a5', rating: 4, client }), false)
  assert.deepEqual(loadQueuedRatings('pk-a5'), {})
})

test('lykkes en ny vurdering direkte, fjernes en ældre fra køen, så den ikke overskriver', async t => {
  const { net, client, handlers } = opsaet(t, 'pk-a6')
  saveQueuedRating('pk-a6', 's-a6', { rating: 1, comment: null })
  assert.equal(await writeSessionRating({ sessionId: 's-a6', rating: 5, client, athleteId: 'pk-a6' }), true)
  assert.deepEqual(loadQueuedRatings('pk-a6'), {})
  handlers().flushOfflineSets()
  await roligt()
  assert.deepEqual(updates(net, 's-a6').map(k => k.values.athlete_rating), [5])
})

test('tekst: kø viser "Gemmes, når du er online", ikke "Ikke gemt"', () => {
  const doc = dom().ownerDocument
  const box = createSessionRating(doc,
    { state: { status: 'queued', rating: 4, note: '', savedNote: '' }, onRate() {}, onNote() {}, onSkip() {} })
  assert.match(box.textContent, /4 af 5\. Gemmes, når du er online/)
  assert.doesNotMatch(box.textContent, /Ikke gemt/)
  assert.equal(box.querySelector('[data-rating="4"]').getAttribute('aria-pressed'), 'true')
  assert.equal(box.querySelector('[data-rating-skip]'), null)
  const fejl = createSessionRating(doc, { state: { status: 'failed', rating: 4, note: '' }, onRate() {}, onNote() {}, onSkip() {} })
  assert.match(fejl.textContent, /Ikke gemt, prøv igen/)
})

test('passets afslutning (sessionView) viser køteksten, når rateSession svarer koe', async () => {
  const now = Date.parse('2026-11-03T12:00:00Z')
  const clock = { Date: { now: () => now }, setInterval() {}, clearInterval() {} }
  const row = (exercise_id, set_number) => ({ exercise_id, set_number, athlete_id: 'synthetic', weight: 60, reps_completed: 5,
    rpe_actual: null, logged_at: '2026-11-03T10:00:00Z' })
  const session = { id: 'sess-k', title: 'Dagens pas', exercises: [{ id: 'a', name: 'Løft A', sets: 2, reps: 5, recommended_weight: 60 }] }
  const week = { id: 'week', sessions: [session] }
  const kald = []
  const p = { enabled: true, athleteId: 'synthetic', currentWeek: week, allWeeks: [week],
    rateSession: (...a) => { kald.push(a); return Promise.resolve(VURDERING_I_KOE) },
    exerciseLogs: [row('a', 1)], logInputs: {}, setLogInputs() {}, parsePlannedRpe: () => null }
  const root = dom(), view = mountSession(root, () => p, { clock })
  try {
    button(root, 'Start dagens pas').click()
    p.exerciseLogs.push(row('a', 2)); view.update()
    root.querySelector('[data-rating="3"]').click()
    await roligt()
    const tekst = root.querySelector('[data-session-rating]').textContent
    assert.match(tekst, /3 af 5\. Gemmes, når du er online/)
    assert.doesNotMatch(tekst, /Ikke gemt/)
    assert.deepEqual(kald, [['sess-k', 3, '']])
  } finally { view.destroy?.() }
})

test('Enkel visning: koe giver egen status og huskes ikke som gemt', async () => {
  const ctl = lavVurdering({ vurder: async () => VURDERING_I_KOE })
  const session = { id: 'enkel-k' }
  ctl.giv(session, 4)
  await roligt()
  assert.equal(ctl.tilstand(session).status, 'koe')
  assert.equal(ctl.gemNote(session), false)
  const fejl = lavVurdering({ vurder: async () => false })
  fejl.giv({ id: 'enkel-f' }, 2)
  await roligt()
  assert.equal(fejl.tilstand({ id: 'enkel-f' }).status, 'fejl')
})
