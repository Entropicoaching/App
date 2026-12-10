// Ordre 3814 (fund D i plan 3807): en fejlet direkte skrivning i skipSet og skipExercise
// gav undefined, så Entropi 2-passet ventede på bekræftelse for altid. Nu false, som
// unskipSet fik i ordre 3456, så passet viser fejlen og "prøv igen".
import test from 'node:test'
import assert from 'node:assert/strict'
await import('./appLog2Fakes.mjs')

globalThis.window = new EventTarget()
globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible' })
Object.defineProperty(globalThis, 'navigator', { configurable: true, writable: true, value: { onLine: true } })

const { lavSaetSkrivning } = await import('./saetSkrivning.js')
const { createSessionController } = await import('../entropi2/session/sessionModel.mjs')
const { quickSetFixture } = await import('../entropi2/session/sessionQuickSetFixture.mjs')

// Lageret kan ikke tage køposten, og nettet svarer med fejl: kun den direkte vej er tilbage.
function opsaet(t) {
  const fuldt = { getItem: () => null, setItem: () => { throw Error('fuldt lager') }, removeItem: () => {} }
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, writable: true, value: fuldt })
  t.after(() => { if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor); else delete globalThis.localStorage })
  const chain = { select: () => chain, limit: () => chain, eq: () => chain, update: () => chain, insert: () => chain, delete: () => chain,
    then: (res, rej) => Promise.resolve({ data: null, error: { message: 'Failed to fetch' } }).then(res, rej) }
  const client = { from: () => chain }
  const flash = []
  const h = lavSaetSkrivning({
    allWeeks: [], athlete: { id: 'spring-a1' }, currentWeek: null, exerciseLogs: [], feedbackInputs: {},
    logInputs: {}, setAllWeeks: () => {}, setExerciseLogs: () => {}, setLogInputs: () => {},
    setLastLoggedSet: () => {}, setRestPause: () => {}, setPendingSyncCount: () => {}, setPendingSessionAction: () => {},
    setSetConfirm: () => {}, setWriteRef: { current: {} }, showFlash: text => flash.push(text),
    fetchExerciseLogs: () => {}, fetchPastLogs: () => {}, setPrToast: () => {}, setPrToastFading: () => {},
    guardWrite: () => client,
  })
  return { h, flash }
}

test('skipSet giver false, når den direkte skrivning fejler', async t => {
  const { h, flash } = opsaet(t)
  assert.equal(await h.skipSet('ov-1', 1, '8'), false)
  assert.equal(flash.length, 1)
})

test('skipExercise giver false, når den direkte skrivning fejler', async t => {
  const { h, flash } = opsaet(t)
  assert.equal(await h.skipExercise({ id: 'ov-1', sets: 2, intensity: 'RPE 8' }), false)
  assert.equal(flash.length, 1)
})

test('passet ender i fejl med "prøv igen", ikke i ventetilstand', async t => {
  const { h } = opsaet(t)
  const f = quickSetFixture()
  f.p.onSkipSet = (id, set, planned) => h.skipSet(id, set, planned)
  f.p.onSkipExercise = ex => h.skipExercise(ex)
  const c = createSessionController(() => f.p); c.start()
  for (const kind of ['set', 'exercise']) {
    const s = c.state()
    if (kind === 'exercise') assert.equal(c.requestSkip(s.key, s.selection.stamp), true)
    assert.equal(await (kind === 'set' ? c.skipSet : c.skipExercise)(s.key, s.selection.stamp), false)
    const efter = c.state()
    assert.equal(efter.skip.busy, false, kind)
    assert.equal(efter.skip.message, '', kind)
    assert.match(efter.error, /prøv igen/i, kind)
    assert.equal(efter.skip.canSet, true, kind)
  }
  c.dispose()
})
