// Ordre 3579: afviser serveren sletningen ved "fortryd" (fx 503, mens nettet er
// oppe), ligger sletningen i køen, men countOfflineSets tæller den ikke, så
// 20-sekunders-runden i AthleteView kører aldrig. Godkender atleten sættet
// igen, svarede Entropi 2 "Vent et øjeblik, sættet slettes stadig" uden at
// prøve sletningen igen, indtil appen blev åbnet på ny. Nu prøver Godkendt
// sletningen igen først. Kun syntetiske rækker.
import test from 'node:test'
import assert from 'node:assert/strict'
await import('./appLog2Fakes.mjs')

Object.defineProperty(globalThis, 'navigator', { configurable: true, writable: true, value: { onLine: true } })

const { lavSaetSkrivning } = await import('./saetSkrivning.js')
const { loadOfflineSets, countOfflineSets } = await import('../offlineSetQueue.js')
const { markNetworkSuccess } = await import('../offlineSession.js')

const vent = () => new Promise(resolve => setImmediate(resolve))
async function roligt() { for (let i = 0; i < 30; i++) await vent() }

function klient(flag) {
  const rows = new Map()
  const client = { from(table) {
    let kind = 'select', body, filters = []
    const chain = {
      select() { return chain }, limit() { return chain }, single() { return chain }, order() { return chain },
      eq(k, v) { filters.push([k, v]); return chain },
      insert(v) { kind = 'insert'; body = v; return chain },
      update(v) { kind = 'update'; body = v; return chain },
      delete() { kind = 'delete'; return chain },
      then(res, rej) {
        const svar = async () => {
          if (table !== 'exercise_logs') return { data: [], error: null }
          const passer = row => filters.every(([k, v]) => row[k] === v)
          if (kind === 'insert') {
            if (rows.has(body.id)) return { data: null, error: { code: '23505' } }
            rows.set(body.id, { ...body })
            return { data: { id: body.id }, error: null }
          }
          const matches = [...rows.values()].filter(passer)
          if (kind === 'delete') {
            if (flag.sletFejler) return { data: null, error: { code: '503', status: 503, message: 'Service Unavailable' } }
            for (const row of matches) rows.delete(row.id)
            return { data: matches.map(row => ({ id: row.id })), error: null }
          }
          if (kind === 'update') for (const row of matches) rows.set(row.id, { ...row, ...body })
          return { data: matches, error: null }
        }
        return svar().then(res, rej)
      },
    }
    return chain
  } }
  return { rows, client }
}

function lager() {
  const map = new Map()
  return { getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, String(value)), removeItem: key => map.delete(key) }
}

function opsaet(t) {
  const storage = lager()
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, writable: true, value: storage })
  globalThis.navigator.onLine = true
  markNetworkSuccess()
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor); else delete globalThis.localStorage
    globalThis.navigator.onLine = true
    markNetworkSuccess()
  })
  const flag = { sletFejler: false }
  const { rows, client } = klient(flag)
  const ex = { id: 'loeft', name: 'Squat', sets: 3, reps: 5 }
  const week = { id: 'uge', sessions: [{ id: 'pas', exercises: [ex] }] }
  const p = { exerciseLogs: [], logInputs: {}, setConfirm: {}, pending: 0 }
  const set = name => value => { p[name] = typeof value === 'function' ? value(p[name]) : value }
  const noop = () => {}
  const ref = { current: {} }
  const handlers = () => lavSaetSkrivning({
    allWeeks: [week], athlete: { id: 'syntetisk-a' }, currentWeek: week, exerciseLogs: p.exerciseLogs, feedbackInputs: {},
    logInputs: p.logInputs, setAllWeeks: noop, setExerciseLogs: set('exerciseLogs'), setLogInputs: set('logInputs'),
    setLastLoggedSet: noop, setRestPause: noop, setPendingSyncCount: set('pending'), setPendingSessionAction: noop,
    setSetConfirm: set('setConfirm'), setWriteRef: ref, showFlash: noop,
    fetchExerciseLogs: noop, fetchPastLogs: noop, setPrToast: noop, setPrToastFading: noop,
    setRekordFejring: noop, fejredeRef: { current: new Set() },
    guardWrite: () => client,
  })
  const godkend = (weight, setNumber = 1) => handlers().logDagensPasSet(ex, setNumber, 3, 5, null,
    { weight: String(weight), reps: '5', rpe: '' }, { sessionOnly: true })
  return { rows, flag, handlers, godkend, storage, p }
}

test('fortryd med afvist sletning: Godkendt igen prøver sletningen og gemmer det nye sæt', async t => {
  const f = opsaet(t)
  assert.equal((await f.godkend(80)).phase, 'saved')
  await roligt()
  assert.equal(f.rows.size, 1)

  f.flag.sletFejler = true
  await f.handlers().undoLoggedSet('loeft', 1)
  await roligt()
  assert.equal(loadOfflineSets('syntetisk-a', f.storage).loeft_1?.op, 'delete', 'sletningen venter i køen')
  assert.equal(countOfflineSets('syntetisk-a', f.storage), 0, 'tælleren ser ikke sletningen, så 20 s-runden starter ikke')
  assert.equal(f.rows.size, 1, 'rækken står stadig hos serveren')

  // Serveren svarer igen. Ingen 'online'-event, ingen genåbning.
  f.flag.sletFejler = false
  const svar = await f.godkend(85)
  await roligt()
  assert.equal(svar.phase, 'saved', 'Godkendt hænger ikke på "sættet slettes stadig"')
  assert.equal(svar.deletePending, undefined)
  assert.equal(f.rows.size, 1, 'én række, ingen dublet')
  assert.equal([...f.rows.values()][0].weight, 85)
  assert.deepEqual(loadOfflineSets('syntetisk-a', f.storage), {})
})

test('fortryd med afvist sletning: fejler serveren stadig, er svaret fortsat "slettes stadig"', async t => {
  const f = opsaet(t)
  assert.equal((await f.godkend(80)).phase, 'saved')
  await roligt()
  f.flag.sletFejler = true
  await f.handlers().undoLoggedSet('loeft', 1)
  await roligt()
  const svar = await f.godkend(85)
  await roligt()
  assert.equal(svar.deletePending, true)
  assert.equal([...f.rows.values()][0].weight, 80, 'den gamle række er urørt')
  assert.equal(loadOfflineSets('syntetisk-a', f.storage).loeft_1?.op, 'delete')
})
