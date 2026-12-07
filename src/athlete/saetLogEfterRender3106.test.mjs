import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { existsSync } from 'node:fs'

// Ordre 3106: samlet-3100 målt i browser. 3056 starter weeks, før atleten er sat, og svaret kommer straks efter
// setAthlete. Værtens exerciseLogsReadRef får først atletens id efter næste visning; fetchExerciseLogs afviste
// læsningen, så et klaret pas stod som 0 af 3 efter genindlæsning. Kun syntetiske id'er.
registerHooks({ resolve(specifier, context, next) {
  if (/(?:^|\/)supabase(?:\.js)?$/.test(specifier) || specifier.endsWith('/progressionState.js')) {
    return { url: new URL('../appRev2Fakes.mjs', import.meta.url).href, shortCircuit: true }
  }
  if (specifier.startsWith('.') && context.parentURL && !/\.[a-z]+$/i.test(specifier)) {
    const url = new URL(specifier + '.js', context.parentURL)
    if (existsSync(url)) return { url: url.href, shortCircuit: true }
  }
  return next(specifier, context)
} })
const { lavLaesninger } = await import('./laesninger.js')

const ATLET = { id: '33333333-3333-4333-8333-333333333333', user_id: '22222222-2222-4222-8222-222222222222', name: 'Syntetisk' }
const UGE = { id: '44444444-4444-4444-8444-444444444444', athlete_id: ATLET.id, week_number: 1, start_date: '2026-12-07',
  sessions: [{ id: '55555555-5555-4555-8555-555555555555', session_order: 1, exercises: [{ id: '66666666-6666-4666-8666-666666666666', exercise_order: 1 }] }] }
const tick = (ms = 0) => new Promise(r => setTimeout(r, ms))

function klient() {
  const kald = []
  return { kald, from(table) {
    kald.push(table)
    const data = table === 'athletes' ? { ...ATLET } : table === 'weeks' ? [structuredClone(UGE)] : []
    const svar = Promise.resolve({ data, error: null })
    const q = new Proxy({}, { get: (_, navn) => navn === 'then' ? (ok, nej) => svar.then(ok, nej)
      : (...args) => { if (table === 'exercise_logs' && navn === 'in' && args[0] === 'exercise_id') kald.push('sæt-log-for-ugen'); return q } })
    return q
  }, rpc() { return Promise.resolve({ data: null, error: null }) } }
}

function start(db, { renderMs }) {
  const ref = { current: { enabled: true, athleteId: null, weekId: null, request: 0 } }
  const faste = {
    role: 'athlete', indbakke2: false, session: { user: { id: ATLET.user_id, email: 'syntetisk@e2e.test' } }, sessionRefs: { current: null },
    guardSession: () => db, guardWrite: () => db, mountedRef: { current: true }, isSessionCurrent: () => true,
    // Som værten: atletens id når først scope-ref'en i næste visning.
    setAthlete: v => { setTimeout(() => { ref.current.athleteId = v.id }, renderMs).unref() },
    onReadError: () => () => {}, setLoadError: () => {},
    athlete: null, currentWeek: null, exerciseHistory: {}, guideStep: 0, readinessInput: {}, readinessCardRef: { current: null }, exerciseLogsReadRef: ref,
  }
  return lavLaesninger(new Proxy(faste, { get: (m, navn) => navn in m ? m[navn] : () => {} })).fetchAthlete()
}

test('sæt-loggen læses, også når værtens scope først følger efter setAthlete', async () => {
  const db = klient()
  await start(db, { renderMs: 15 })
  await tick(120)
  assert.equal(db.kald.includes('sæt-log-for-ugen'), true, 'ugens sæt-log skal læses')
})

test('sæt-loggen læses ikke, hvis scope aldrig følger atleten (anden session)', async () => {
  const db = klient()
  await start(db, { renderMs: 100000 })
  await tick(1300)
  assert.equal(db.kald.includes('sæt-log-for-ugen'), false)
})
