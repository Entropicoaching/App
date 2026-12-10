// Ordre 3589 (fund 3 i plan 3563): skipSet og logDagensPasSet giver et svar, som "Pas lavet"/"Ikke lavet" kan læse.
// true = sættet står (sendt eller i køen); false = det blev ikke gemt. Før gav begge undefined, også ved fejl.
import test from 'node:test'
import assert from 'node:assert/strict'
await import('./appLog2Fakes.mjs')

globalThis.window = new EventTarget()
globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible' })
Object.defineProperty(globalThis, 'navigator', { configurable: true, writable: true, value: { onLine: true } })

const { lavSaetSkrivning } = await import('./saetSkrivning.js')

// Falsk klient: `nede` giver en afvisning fra serveren (ikke netfejl), så intet ender i en kø.
function klient() {
  const net = { nede: false, kald: [] }
  const client = { from(table) {
    const op = { table, kind: 'select', values: null }
    const chain = {
      select() { return chain }, limit() { return chain }, eq() { return chain }, maybeSingle() { return chain }, single() { return chain },
      order() { return chain }, in() { return chain }, upsert(v) { op.kind = 'upsert'; op.values = v; return chain },
      update(v) { op.kind = 'update'; op.values = v; return chain },
      insert(v) { op.kind = 'insert'; op.values = v; return chain },
      then(res, rej) {
        if (net.nede) return Promise.resolve({ data: null, error: { code: '42501', message: 'afvist' } }).then(res, rej)
        if (op.kind !== 'select') net.kald.push(op)
        return Promise.resolve({ data: op.kind === 'select' ? [] : [{ id: 'r1' }], error: null }).then(res, rej)
      },
    }
    return chain
  } }
  return { net, client }
}

// Uden localStorage kan lageret ikke tage sættet; så skriver skipSet og logSet direkte (den vej, hvor fejlen før blev skjult).
function opsaet() {
  const { net, client } = klient()
  const flash = []
  const h = lavSaetSkrivning({
    allWeeks: [], athlete: { id: 'syntetisk-3589' }, currentWeek: null, exerciseLogs: [], feedbackInputs: {},
    logInputs: {}, setAllWeeks: () => {}, setExerciseLogs: () => {}, setLogInputs: () => {},
    setLastLoggedSet: () => {}, setRestPause: () => {}, setPendingSyncCount: () => {}, setPendingSessionAction: () => {},
    setSetConfirm: () => {}, setWriteRef: { current: {} }, showFlash: (tekst, art) => flash.push([tekst, art]),
    fetchExerciseLogs: () => {}, fetchPastLogs: () => {}, setPrToast: () => {}, setPrToastFading: () => {},
    guardWrite: () => client,
  })
  return { net, h, flash }
}

test('skipSet: afvist skrivning giver false og én dansk besked', async () => {
  const { net, h, flash } = opsaet()
  net.nede = true
  assert.equal(await h.skipSet('ex1', 1, null), false)
  assert.equal(flash.length, 1)
  assert.match(flash[0][0], /kunne ikke springes over/)
})

test('skipSet: gemt sprunget sæt giver true', async () => {
  const { net, h } = opsaet()
  assert.equal(await h.skipSet('ex1', 2, null), true)
  assert.equal(net.kald.some(k => k.table === 'exercise_logs' && k.values?.skipped === true), true)
})

test('logDagensPasSet: ugyldigt sæt giver false (før undefined, som "Pas lavet" talte som gemt)', async () => {
  const { h } = opsaet()
  assert.equal(await h.logDagensPasSet({ id: 'ex1' }, 1, 3, 'x', null, { weight: '80', reps: '', rpe: '', note: '' }), false)
})
