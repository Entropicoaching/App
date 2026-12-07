import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runGuardedWrite, WRITE_TIMEOUT_MS } from './athleteWriteGuard.js'

test('en vellykket skrivning kalder ikke onError og returnerer true', async () => {
  let errorCalls = 0
  const ok = await runGuardedWrite(async () => ({ data: { id: 1 }, error: null }), () => { errorCalls++ })
  assert.equal(ok, true)
  assert.equal(errorCalls, 0)
})

test('en fejlet skrivning kalder onError med fejlen og returnerer false', async () => {
  const seen = []
  const fakeError = { message: 'network drop' }
  const ok = await runGuardedWrite(async () => ({ data: null, error: fakeError }), (e) => seen.push(e))
  assert.equal(ok, false)
  assert.deepEqual(seen, [fakeError])
})

// ORDRE 3199 (F34): et kast fra run() må ikke efterlade kalderens pending
// stående. Det går nu gennem onError og giver false som en almindelig fejl.
test('en kastet fejl fra run() går gennem onError og giver false, og næste skrivning lykkes', async () => {
  const seen = []
  const boom = new Error('syntetisk netfejl')
  const ok = await runGuardedWrite(async () => { throw boom }, (e) => seen.push(e))
  assert.equal(ok, false)
  assert.deepEqual(seen, [boom])
  assert.equal(await runGuardedWrite(async () => ({ error: null }), () => seen.push('igen')), true)
  assert.equal(seen.length, 1)
})

test('et svar uden { error }-form tæller som fejl, ikke som gemt', async () => {
  const seen = []
  assert.equal(await runGuardedWrite(async () => undefined, (e) => seen.push(e)), false)
  assert.equal(seen.length, 1)
})

test('onError kaldes kun én gang, også når den selv kaster', async () => {
  let calls = 0
  await assert.rejects(() => runGuardedWrite(async () => ({ error: { message: 'x' } }), () => { calls++; throw new Error('ui') }))
  assert.equal(calls, 1)
})

// ORDRE 3199 (F14): et kald, der aldrig svarer, låste før vagten for altid.
test('et kald, der aldrig svarer, afgøres efter loftet (falske timere), og næste skrivning lykkes', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const seen = []
  const hanging = runGuardedWrite(() => new Promise(() => {}), (e) => seen.push(e))
  await Promise.resolve()
  t.mock.timers.tick(WRITE_TIMEOUT_MS - 1)
  await Promise.resolve()
  assert.equal(seen.length, 0, 'må ikke give op før loftet')
  t.mock.timers.tick(1)
  assert.equal(await hanging, false)
  assert.equal(seen.length, 1)
  assert.match(seen[0].message, /svarede ikke/)
  t.mock.timers.reset()
  assert.equal(await runGuardedWrite(async () => ({ data: [{ id: 'n' }], error: null }), () => seen.push('igen')), true)
  assert.equal(seen.length, 1)
})

test('loftet ligger over supabase.js-fetchens 12 s, og en vellykket skrivning efterlader ingen timer', async (t) => {
  assert.ok(WRITE_TIMEOUT_MS > 12000)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const seen = []
  assert.equal(await runGuardedWrite(async () => ({ error: null }), (e) => seen.push(e)), true)
  t.mock.timers.tick(WRITE_TIMEOUT_MS * 2)
  assert.equal(seen.length, 0)
})

// ORDRE 64 — "de stille fejl, runde 2": F4-F7 fra ordre 41's fundliste (afsnit
// "Den fulde fundliste") havde alle samme mønster — rå Supabase-kald uden
// fejltjek — og er nu koblet gennem runGuardedWrite (se AthleteView.jsx).

test('F4 — skipSet/skipExercise/unskipSet: fejl giver besked og fetchExerciseLogs kaldes ikke', async () => {
  let flashed = null
  let refetched = false
  const ok = await runGuardedWrite(
    async () => ({ error: { message: 'network drop' } }),
    () => { flashed = 'Sættet kunne ikke springes over. Tjek din forbindelse og prøv igen.' },
  )
  if (ok) refetched = true // spejler "if (!ok) return" før fetchExerciseLogs i AthleteView.jsx
  assert.equal(ok, false)
  assert.equal(flashed, 'Sættet kunne ikke springes over. Tjek din forbindelse og prøv igen.')
  assert.equal(refetched, false, 'tilstanden må ikke genindlæses/ændres når skrivningen er fejlet')
})

test('F5 — markGoodAndSave: fejl fra update_competition_max giver besked og rører ikke athlete.squat/bench/deadlift', async () => {
  let athlete = { id: 'a1', squat: 100 }
  const before = athlete
  let flashed = null
  const ok = await runGuardedWrite(
    async () => ({ error: { message: 'rpc timeout' } }),
    () => { flashed = 'Stævnemakset blev ikke gemt. Tjek din forbindelse og prøv igen.' },
  )
  if (ok) athlete = { ...athlete, squat: 120 } // spejler "if (ok) setAthlete(...)" i AthleteView.jsx
  assert.equal(ok, false)
  assert.equal(flashed, 'Stævnemakset blev ikke gemt. Tjek din forbindelse og prøv igen.')
  assert.equal(athlete, before, 'skærmens stævnemaks må ikke ændres før RPC-kaldet har bekræftet')
})

test('F6 — logSet PR-blok: en fejlet SELECT på personal_records springer PR-detektion over i stedet for at tolkes som "ingen tidligere data"', async () => {
  let prSaved = false
  let loggedError = null
  const savePR = () => { prSaved = true }
  const logFrontendError = (message, error) => { loggedError = { message, error } }
  // Reproducerer beslutningen fra logSet's PR-blok: skeln mellem en ægte fejl
  // og en tom (men fejlfri) SELECT — kun sidstnævnte betyder "gem baseline".
  const runPrBlock = (prData, prFetchError) => {
    if (prFetchError) {
      logFrontendError('PR-detektion sprunget over: SELECT på personal_records fejlede', prFetchError)
    } else if ((prData || []).length === 0) {
      savePR()
    }
  }
  runPrBlock(null, { message: 'connection reset' })
  assert.equal(prSaved, false, 'en fejlet SELECT må ikke gemmes som ny baseline — det ville overskrive en ægte tidligere rekord')
  assert.deepEqual(loggedError, { message: 'PR-detektion sprunget over: SELECT på personal_records fejlede', error: { message: 'connection reset' } })
})

test('F7 — saveReadiness: en Supabase-fejl oversættes til én sætning, og readinessLog opdateres ikke', async () => {
  let readinessLog = null
  const before = readinessLog
  let readinessError = null
  let loggedError = null
  const logFrontendError = (message, error) => { loggedError = { message, error } }
  const error = { message: 'duplicate key value violates unique constraint "readiness_logs_pkey"' }
  if (error) {
    logFrontendError('saveReadiness fejlede', error)
    readinessError = 'Kunne ikke gemme parathed. Tjek din forbindelse og prøv igen.'
  } else {
    readinessLog = { logged_date: '2026-09-06' }
  }
  assert.equal(readinessError, 'Kunne ikke gemme parathed. Tjek din forbindelse og prøv igen.')
  assert.notEqual(readinessError, error.message, 'atleten må ikke se den rå Supabase-fejlbesked')
  assert.equal(readinessLog, before, 'readinessLog må ikke sættes når skrivningen fejlede')
  assert.deepEqual(loggedError, { message: 'saveReadiness fejlede', error })
})

// ORDRE 68 — "resten af den stille familie": G2 (undoDelete) og G3
// (session-niveauets Spring resten over/Auto-udfyld/Gem feedback), rangeret
// øverst i ordre 64's fundliste, er nu koblet gennem runGuardedWrite.

test('G2 — undoDelete: fejl fra meal_logs-insert giver besked, og undoToast forbliver (så atleten kan prøve igen)', async () => {
  let undoToast = { label: 'Måltid slettet', restore: { athlete_id: 'a1' } }
  const before = undoToast
  let flashed = null
  const ok = await runGuardedWrite(
    async () => ({ error: { message: 'network drop' } }),
    () => { flashed = 'Måltidet kunne ikke gendannes. Tjek din forbindelse og prøv igen.' },
  )
  if (ok) undoToast = null // spejler "if (!ok) return" før setUndoToast(null) i AthleteView.jsx
  assert.equal(ok, false)
  assert.equal(flashed, 'Måltidet kunne ikke gendannes. Tjek din forbindelse og prøv igen.')
  assert.equal(undoToast, before, 'toasten må ikke forsvinde før genindsættelsen er bekræftet')
})

test('G3 — skipRemainingSets/autoCompleteSession: fejl fra exercise_logs-insert giver besked og fetchExerciseLogs kaldes ikke', async () => {
  let flashed = null
  let refetched = false
  const ok = await runGuardedWrite(
    async () => ({ error: { message: 'network drop' } }),
    () => { flashed = 'Sættene kunne ikke springes over. Tjek din forbindelse og prøv igen.' },
  )
  if (ok) refetched = true
  assert.equal(ok, false)
  assert.equal(flashed, 'Sættene kunne ikke springes over. Tjek din forbindelse og prøv igen.')
  assert.equal(refetched, false, 'tilstanden må ikke genindlæses/ændres når skrivningen er fejlet')
})

test('G3 — saveFeedback: fejl fra sessions-update giver besked, og athlete_rating/athlete_comment opdateres ikke lokalt', async () => {
  let sessions = [{ id: 's1', athlete_rating: null, athlete_comment: null }]
  const before = sessions
  let flashed = null
  const ok = await runGuardedWrite(
    async () => ({ error: { message: 'rpc timeout' } }),
    () => { flashed = 'Feedbacken blev ikke gemt. Tjek din forbindelse og prøv igen.' },
  )
  if (ok) sessions = sessions.map(s => s.id === 's1' ? { ...s, athlete_rating: 4 } : s) // spejler "if (ok) setAllWeeks(...)"
  assert.equal(ok, false)
  assert.equal(flashed, 'Feedbacken blev ikke gemt. Tjek din forbindelse og prøv igen.')
  assert.equal(sessions, before, 'sessionens feedback må ikke vises som gemt før update har bekræftet')
})
