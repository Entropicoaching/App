// Ordre 4155: sætlog uden net. En atlet i et center uden dækning skal kunne logge flere sæt i træk.
// Sættene ligger i telefonens kø (offlineSetQueue.js), står i passet med "venter på net", overlever
// genindlæsning og sendes præcis én gang i rækkefølge, når nettet er tilbage. Kun syntetiske data.
import './sessionSaveRegister.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mountSession } from './sessionView.mjs'
import { dom } from './a11y-dom.mjs'
import { loadOfflineSets, orderedOfflineSets, overlayQueuedSets } from '../../offlineSetQueue.js'
import { markNetworkSuccess } from '../../offlineSession.js'
import { rows, calls, reset, mode } from './sessionSaveBoundary.mjs'
const { lavSaetSkrivning } = await import('../../athlete/saetSkrivning.js')

function setup(t, { values = new Map() } = {}) {
  reset(); markNetworkSuccess()
  const storage = { getItem: k => values.get(k) ?? null, setItem: (k, v) => values.set(k, v), removeItem: k => values.delete(k) }
  const nav = { onLine: false }
  for (const [key, value] of [['localStorage', storage], ['navigator', nav]]) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value, writable: true })
    t.after(() => { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key] })
  }
  const ex = { id: 'lift', name: 'Løft', sets: 4, reps: 5, recommended_weight: 80 }
  const week = { id: 'week', athlete_id: 'synthetic-a', sessions: [{ id: 'session', exercises: [ex] }] }
  // Som værten efter en genindlæsning: serverens rækker plus køens poster lagt ovenpå.
  const queue = loadOfflineSets('synthetic-a', storage)
  const p = { enabled: true, athleteId: 'synthetic-a', currentWeek: week, allWeeks: [week],
    exerciseLogs: overlayQueuedSets([], queue, 'synthetic-a'), logInputs: {}, pendingSyncKeys: Object.keys(queue),
    setConfirm: {}, parsePlannedRpe: () => null }
  const set = name => value => { p[name] = typeof value === 'function' ? value(p[name]) : value }
  p.setLogInputs = set('logInputs')
  const ref = { current: {} }, noop = () => {}
  const handlers = () => lavSaetSkrivning({ athlete: { id: p.athleteId }, allWeeks: p.allWeeks, currentWeek: p.currentWeek,
    exerciseLogs: p.exerciseLogs, logInputs: p.logInputs, feedbackInputs: {}, setWriteRef: ref,
    setExerciseLogs: set('exerciseLogs'), setLogInputs: p.setLogInputs, setSetConfirm: set('setConfirm'),
    setPendingSyncCount() { p.pendingSyncKeys = Object.keys(loadOfflineSets(p.athleteId, storage)) },
    setLastLoggedSet: noop, setRestPause: noop, fetchExerciseLogs: noop, setPrToast: noop, setPrToastFading: noop, showFlash: noop })
  p.onLogSet = (...args) => handlers().logDagensPasSet(...args)
  const root = dom(), view = mountSession(root, () => p, { clock: { Date, setInterval: () => 1, clearInterval: noop } })
  t.after(() => { view.dispose(); markNetworkSuccess() })
  view.controller.start()
  const approve = (weight = '82,5') => { const s = view.controller.state(); return view.controller.approve(s.key,
    { weight, reps: '5', rpe: '', note: '' }, s.selection.stamp) }
  const online = () => { nav.onLine = true; mode('ok'); markNetworkSuccess() }
  return { root, p, view, storage, values, handlers, approve, online, nav }
}

// Det synlige mærke ved knappen (eller i opsummeringen) og statuslinjen for skærmlæsere.
const tekst = f => { f.view.update(); return [f.root.querySelector('[data-announce]'), ...f.root.querySelectorAll('[data-venter-paa-net]')].map(n => n.textContent).join(' | ') }
const maerke = f => { f.view.update(); return f.root.querySelectorAll('[data-venter-paa-net]') }
const sendt = () => [...rows.values()].map(r => `${r.exercise_id}_${r.set_number}`).sort()

test('uden net kan tre sæt logges i træk; næste sæt låses ikke af køen', async t => {
  const f = setup(t)
  for (const w of ['80', '82,5', '85']) await f.approve(w)
  const s = f.view.controller.state()
  assert.equal(s.next?.setNumber, 4, 'passet står på sæt 4, ikke fast på sæt 1')
  assert.equal(s.phase, 'idle')
  assert.deepEqual(orderedOfflineSets('synthetic-a', f.storage).map(([key]) => key), ['lift_1', 'lift_2', 'lift_3'])
  assert.equal(calls.filter(c => c.op === 'insert').length, 0, 'intet sendt uden net')
})

test('passet viser "3 sæt venter på net" synligt, og mærket forsvinder efter synk', async t => {
  const f = setup(t)
  for (const w of ['80', '82,5', '85']) await f.approve(w)
  assert.match(tekst(f), /3 sæt venter på net/)
  assert.equal(maerke(f).length, 1, 'ét synligt mærke ved knappen')
  assert.equal(maerke(f)[0].getAttribute('role'), 'status')
  f.online(); await f.handlers().flushOfflineSets()
  assert.doesNotMatch(tekst(f), /venter på net/i)
  assert.equal(maerke(f).length, 0)
})

test('genindlæsning: køen overlever, passet fortsætter ved sæt 4 med mærket', async t => {
  const first = setup(t)
  for (const w of ['80', '82,5', '85']) await first.approve(w)
  first.view.dispose()
  const f = setup(t, { values: first.values })
  assert.equal(f.view.controller.state().next?.setNumber, 4)
  assert.match(tekst(f), /3 sæt venter på net/)
  // Værdierne fra køen er de godkendte, ikke planens.
  assert.deepEqual(f.p.exerciseLogs.map(r => Number(r.weight)), [80, 82.5, 85])
})

test('nettet tilbage: hvert sæt sendes én gang i rækkefølge, også ved to samtidige runder', async t => {
  const f = setup(t)
  for (const w of ['80', '82,5', '85']) await f.approve(w)
  f.online()
  await Promise.all([f.handlers().flushOfflineSets(), f.handlers().flushOfflineSets()])
  await f.handlers().flushOfflineSets()
  assert.deepEqual(sendt(), ['lift_1', 'lift_2', 'lift_3'])
  assert.equal(rows.size, 3, 'ingen dubletter')
  assert.deepEqual(calls.filter(c => c.op === 'insert').map(c => c.body.set_number), [1, 2, 3])
  assert.deepEqual(Object.keys(loadOfflineSets('synthetic-a', f.storage)), [])
  assert.equal(f.view.controller.state().done, 3)
})

test('svaret forsvinder efter serveren har gemt: genafspilningen giver ingen dublet', async t => {
  const f = setup(t)
  await f.approve('80')
  f.online(); mode('lost')
  await f.handlers().flushOfflineSets()
  mode('ok'); markNetworkSuccess()
  await f.handlers().flushOfflineSets()
  assert.deepEqual(sendt(), ['lift_1'])
  assert.deepEqual(Object.keys(loadOfflineSets('synthetic-a', f.storage)), [])
})

test('fejl fra serveren: sættene bliver i køen i samme rækkefølge og sendes ved næste runde', async t => {
  const f = setup(t)
  for (const w of ['80', '82,5']) await f.approve(w)
  f.nav.onLine = true; mode('offline')
  await f.handlers().flushOfflineSets()
  assert.equal(rows.size, 0)
  assert.deepEqual(orderedOfflineSets('synthetic-a', f.storage).map(([key]) => key), ['lift_1', 'lift_2'])
  assert.match(tekst(f), /2 sæt venter på net/)
  f.online(); await f.handlers().flushOfflineSets()
  assert.deepEqual(sendt(), ['lift_1', 'lift_2'])
})

test('et sæt der venter på net står ikke som bekræftet, og passet kan ikke afsluttes som gemt', async t => {
  const f = setup(t)
  for (const w of ['80', '82,5', '85', '85']) await f.approve(w)
  const s = f.view.controller.state()
  assert.equal(s.done, 0, 'intet er bekræftet uden net')
  assert.equal(s.feeling, null, 'passets vurdering kræver bekræftede sæt')
  // Som ved et sæt der gemmes: passet venter på sit sidste sæt i stedet for at vise opsummeringen.
  assert.equal(s.summary, false); assert.equal(s.next.setNumber, 4); assert.equal(s.phase, 'queued')
  assert.match(tekst(f), /4 sæt venter på net/)
})
