// Ordre 3230 (F15 i plan 3181): et sæt fra Entropi 2-passet (sessionOnly) skriver
// rekorden i personal_records efter samme regel som den gamle fane (ordre 456):
// først når sættet er hos serveren, også når køen sender det senere, og én gang.
// Coachens PR-tidslinje og Stævne-fanen læser personal_records.
import test from 'node:test'
import assert from 'node:assert/strict'
await import('./appLog2Fakes.mjs')

Object.defineProperty(globalThis, 'navigator', { configurable: true, writable: true, value: { onLine: true } })

const { lavSaetSkrivning } = await import('./saetSkrivning.js')
const { bygGrundlag } = await import('./rekorder.js')
const { loadOfflineSets, loadQueuedRecords } = await import('../offlineSetQueue.js')
const { markNetworkSuccess } = await import('../offlineSession.js')

const vent = () => new Promise(resolve => setImmediate(resolve))
async function roligt() { for (let i = 0; i < 30; i++) await vent() }

// Falsk klient med to tabeller. Kun syntetiske rækker.
function klient() {
  const tabeller = { exercise_logs: new Map(), personal_records: [] }
  const client = { from(table) {
    let kind = 'select', body, filters = []
    const chain = {
      select() { return chain }, limit() { return chain }, single() { return chain },
      eq(k, v) { filters.push([k, v]); return chain },
      insert(v) { kind = 'insert'; body = v; return chain },
      update(v) { kind = 'update'; body = v; return chain },
      delete() { kind = 'delete'; return chain },
      then(res, rej) {
        const svar = async () => {
          if (!globalThis.navigator.onLine) return { data: null, error: { message: 'Failed to fetch' } }
          const passer = row => filters.every(([k, v]) => row[k] === v)
          if (table === 'personal_records') {
            if (kind === 'insert') { tabeller.personal_records.push({ ...body }); return { data: null, error: null } }
            return { data: tabeller.personal_records.filter(passer), error: null }
          }
          const rows = tabeller.exercise_logs
          if (kind === 'insert') {
            if (rows.has(body.id)) return { data: null, error: { code: '23505' } }
            rows.set(body.id, { ...body })
            return { data: { id: body.id }, error: null }
          }
          const matches = [...rows.values()].filter(passer)
          if (kind === 'update') for (const row of matches) rows.set(row.id, { ...row, ...body })
          if (kind === 'select') return { data: matches, error: null }
          return { data: matches.map(row => ({ id: row.id })), error: null }
        }
        return svar().then(res, rej)
      },
    }
    return chain
  } }
  return { tabeller, client }
}

function lager() {
  const map = new Map()
  return { getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, String(value)), removeItem: key => map.delete(key) }
}

function opsaet(t, { online = true } = {}) {
  const storage = lager()
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, writable: true, value: storage })
  globalThis.navigator.onLine = online
  markNetworkSuccess()
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor); else delete globalThis.localStorage
    globalThis.navigator.onLine = true
    markNetworkSuccess()
  })
  const { tabeller, client } = klient()
  const ex = { id: 'loeft', name: 'Squat', sets: 3, reps: 5 }
  const week = { id: 'uge', sessions: [{ id: 'pas', exercises: [ex] }] }
  const p = { exerciseLogs: [], logInputs: {}, setConfirm: {} }
  const set = name => value => { p[name] = typeof value === 'function' ? value(p[name]) : value }
  const noop = () => {}
  const ref = { current: {} }
  const handlers = () => lavSaetSkrivning({
    allWeeks: [week], athlete: { id: 'syntetisk-a' }, currentWeek: week, exerciseLogs: p.exerciseLogs, feedbackInputs: {},
    logInputs: p.logInputs, setAllWeeks: noop, setExerciseLogs: set('exerciseLogs'), setLogInputs: set('logInputs'),
    setLastLoggedSet: noop, setRestPause: noop, setPendingSyncCount: noop, setPendingSessionAction: noop,
    setSetConfirm: set('setConfirm'), setWriteRef: ref, showFlash: noop,
    fetchExerciseLogs: noop, fetchPastLogs: noop, setPrToast: noop, setPrToastFading: noop,
    rekordGrundlagFoer: bygGrundlag([{ navn: 'Squat', weight: 80, reps: 5 }]),
    setRekordFejring: noop, fejredeRef: { current: new Set() },
    guardWrite: () => client,
  })
  const godkend = (weight, setNumber = 1) => handlers().logDagensPasSet(ex, setNumber, 3, 5, null,
    { weight: String(weight), reps: '5', rpe: '' }, { sessionOnly: true })
  return { tabeller, handlers, godkend, storage }
}

test('Entropi 2-sæt med rekord skriver én række i personal_records, også når det gemmes igen', async t => {
  const f = opsaet(t)
  const svar = await f.godkend(85)
  assert.equal(svar.phase, 'saved')
  await roligt()
  assert.deepEqual(f.tabeller.personal_records, [{ athlete_id: 'syntetisk-a', exercise_name: 'Squat', weight: 85, reps: 5 }])
  await f.godkend(85)
  await roligt()
  assert.equal(f.tabeller.personal_records.length, 1, 'gem igen giver ingen dublet')
  assert.deepEqual(loadQueuedRecords('syntetisk-a', f.storage), {})
})

test('Entropi 2-sæt uden rekord skriver intet i personal_records', async t => {
  const f = opsaet(t)
  assert.equal((await f.godkend(70)).phase, 'saved')
  await roligt()
  assert.equal(f.tabeller.personal_records.length, 0)
})

test('Entropi 2-rekord uden net skrives først, når køen har sendt sættet', async t => {
  const f = opsaet(t, { online: false })
  assert.equal((await f.godkend(85)).phase, 'queued')
  await roligt()
  assert.equal(f.tabeller.personal_records.length, 0, 'ingen rekord før sættet er hos serveren')
  assert.deepEqual(loadOfflineSets('syntetisk-a', f.storage).loeft_1.pr, { exercise_name: 'Squat', weight: 85, reps: 5 })
  globalThis.navigator.onLine = true
  await f.handlers().flushOfflineSets()
  await roligt()
  assert.equal(f.tabeller.exercise_logs.size, 1)
  assert.deepEqual(f.tabeller.personal_records, [{ athlete_id: 'syntetisk-a', exercise_name: 'Squat', weight: 85, reps: 5 }])
  await f.handlers().flushOfflineSets()
  await roligt()
  assert.equal(f.tabeller.personal_records.length, 1)
})
