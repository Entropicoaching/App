import { test, mock } from 'node:test'
import assert from 'node:assert/strict'
import process from 'node:process'
import { shouldReloadOnControllerChange, nudgeServiceWorker, createReloadGate, hasUnsavedFocusedField, DEFER_MAX_MS } from './appUpdate.js'
import { runGuardedWrite, hasPendingGuardedWrite } from './athleteWriteGuard.js'

// ORDRE 167 · commit 2 — Login (og strukturelt hele appens skal) genindlæste
// sig selv midt i den ALLERFØRSTE sideindlæsning: self.clients.claim() i
// public/sw.js's activate-håndtering fyrer controllerchange for enhver klient
// der lige har registreret workeren for første gang, ikke kun ved en ægte
// deploy-afløsning. Se docs/RAPPORT-167-DEL1.md for målingen der fandt det.

test('en ny bruger uden en tidligere service worker (hadController=false) udløser IKKE et genload', () => {
  assert.equal(shouldReloadOnControllerChange(false, false), false)
})

test('en ægte afløsning af en tidligere aktiv worker (hadController=true) udløser et genload', () => {
  assert.equal(shouldReloadOnControllerChange(true, false), true)
})

test('et genload allerede i gang (refreshing=true) udløser ikke et andet, selv ved en ægte afløsning', () => {
  assert.equal(shouldReloadOnControllerChange(true, true), false)
})

test('en ny bruger med et genload "i gang" (umuligt i praksis, men skal stadig være falsk) udløser ikke', () => {
  assert.equal(shouldReloadOnControllerChange(false, true), false)
})

// Generalprøven (ordre 80): mens en ny service worker installeres, afviser reg.update() med
// InvalidStateError. Den afvisning må ikke slippe ud som en ufanget browserfejl.
test('en afvist reg.update() fanges, og getRegistration-fejl fanges også', async () => {
  const loose = []
  const onRejection = reason => loose.push(reason)
  process.on('unhandledRejection', onRejection)
  try {
    const invalid = Object.assign(new Error('The object is in an invalid state.'), { name: 'InvalidStateError' })
    await nudgeServiceWorker({ getRegistration: async () => ({ update: () => Promise.reject(invalid) }) })
    await nudgeServiceWorker({ getRegistration: () => Promise.reject(invalid) })
    await nudgeServiceWorker(undefined)
    await new Promise(resolve => setTimeout(resolve, 20))
    assert.deepEqual(loose, [])
  } finally { process.off('unhandledRejection', onRejection) }
})

// ORDRE 3206 (F21): ny build-id må ikke genindlæse midt i en skrivning eller et
// fokuseret felt med ugemt tekst. Falske timere styrer udsættelsen.

function gateWith(state) {
  mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  let reloads = 0
  const gate = createReloadGate({
    reload: () => { reloads += 1 },
    isWritePending: () => state.writing,
    hasUnsavedField: () => state.field,
  })
  return { gate, reloads: () => reloads }
}

test('uden skrivning og uden felt med tekst genindlæses straks som i dag', t => {
  t.after(() => mock.timers.reset())
  const { gate, reloads } = gateWith({ writing: false, field: false })
  gate.request()
  assert.equal(reloads(), 1)
  gate.request()
  assert.equal(reloads(), 1, 'kun én genindlæsning')
})

test('en igangværende skrivning udsætter genindlæsningen, som sker efter frigivelse', t => {
  t.after(() => mock.timers.reset())
  const state = { writing: true, field: false }
  const { gate, reloads } = gateWith(state)
  gate.request()
  mock.timers.tick(5000)
  assert.equal(reloads(), 0)
  state.writing = false
  mock.timers.tick(1000)
  assert.equal(reloads(), 1)
  mock.timers.tick(DEFER_MAX_MS)
  assert.equal(reloads(), 1)
})

test('en hængende skrivning udsætter højst én gang på DEFER_MAX_MS', t => {
  t.after(() => mock.timers.reset())
  const { gate, reloads } = gateWith({ writing: true, field: false })
  gate.request()
  mock.timers.tick(DEFER_MAX_MS - 1)
  assert.equal(reloads(), 0)
  mock.timers.tick(1)
  assert.equal(reloads(), 1)
})

test('et fokuseret felt med tekst udsætter, til feltet er tomt, også efter loftet', t => {
  t.after(() => mock.timers.reset())
  const state = { writing: false, field: true }
  const { gate, reloads } = gateWith(state)
  gate.request()
  mock.timers.tick(DEFER_MAX_MS * 2)
  assert.equal(reloads(), 0)
  state.field = false
  mock.timers.tick(1000)
  assert.equal(reloads(), 1)
})

test('skjules siden under udsættelsen, genindlæses straks', t => {
  t.after(() => mock.timers.reset())
  const { gate, reloads } = gateWith({ writing: true, field: true })
  gate.pageHidden()
  assert.equal(reloads(), 0, 'intet at genindlæse før en ny build-id')
  gate.request()
  assert.equal(reloads(), 0)
  gate.pageHidden()
  assert.equal(reloads(), 1)
})

test('hasUnsavedFocusedField ser kun tekstfelter med indhold', () => {
  assert.equal(hasUnsavedFocusedField({ activeElement: { tagName: 'TEXTAREA', value: 'hej' } }), true)
  assert.equal(hasUnsavedFocusedField({ activeElement: { tagName: 'TEXTAREA', value: '  ' } }), false)
  assert.equal(hasUnsavedFocusedField({ activeElement: { tagName: 'INPUT', type: 'number', value: '82.5' } }), true)
  assert.equal(hasUnsavedFocusedField({ activeElement: { tagName: 'INPUT', type: 'checkbox', value: 'on' } }), false)
  assert.equal(hasUnsavedFocusedField({ activeElement: { tagName: 'INPUT', value: 'x', readOnly: true } }), false)
  assert.equal(hasUnsavedFocusedField({ activeElement: { tagName: 'BUTTON' } }), false)
  assert.equal(hasUnsavedFocusedField({ activeElement: null }), false)
})

test('runGuardedWrite melder pending, mens den kører, og frigiver også ved timeout', async () => {
  let finish
  const write = runGuardedWrite(() => new Promise(resolve => { finish = resolve }), () => {})
  assert.equal(hasPendingGuardedWrite(), true)
  await new Promise(resolve => setImmediate(resolve))
  finish({ error: null })
  assert.equal(await write, true)
  assert.equal(hasPendingGuardedWrite(), false)
  const hung = runGuardedWrite(() => new Promise(() => {}), () => {}, 5)
  assert.equal(hasPendingGuardedWrite(), true)
  assert.equal(await hung, false)
  assert.equal(hasPendingGuardedWrite(), false)
})
