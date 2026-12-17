// Ordre 4391 (Marc 17. dec.: "når man logger træning og bruger den nye log alle sæt, er der en fortryd og det tager
// lidt tid"): "Alle sæt klaret" logger sættene i selve trykket og viser dem straks som klaret. Fortryd står bagefter
// i 10 sekunder som en lille knap, sletter de netop loggede sæt igen og blokerer intet andet; uden net virker
// fortryd også i telefonens kø, og et sæt sendes højst én gang. Kun syntetiske data.
import './sessionSaveRegister.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mountSession } from './sessionView.mjs'
import { dom } from './a11y-dom.mjs'
import { loadOfflineSets, orderedOfflineSets, overlayQueuedSets } from '../../offlineSetQueue.js'
import { markNetworkSuccess } from '../../offlineSession.js'
import { rows, calls, reset, mode } from './sessionSaveBoundary.mjs'
import { alleSaetForOevelse, lavAlleSaetKlaret } from './alleSaet/alleSaetKlaret.mjs'
const { lavSaetSkrivning } = await import('../../athlete/saetSkrivning.js')

const LOEFT = { id: 'lift', name: 'Løft', sets: 4, reps: '5', intensity: 'RPE 8', recommended_weight: 80 }
const ANDET = { id: 'other', name: 'Andet løft', sets: 2, reps: '8', intensity: null, recommended_weight: 40 }
const rpeAf = text => /RPE (\d+(?:\.\d+)?)/.exec(String(text ?? ''))?.[1] != null ? Number(/RPE (\d+(?:\.\d+)?)/.exec(text)[1]) : null
const vent = (ms = 5) => new Promise(r => setTimeout(r, ms))

function fakeTimers() {
  let id = 0
  const pending = new Map()
  return { pending, setTimeout(fn, ms) { pending.set(++id, { fn, ms }); return id }, clearTimeout(i) { pending.delete(i) },
    fire() { const all = [...pending.values()]; pending.clear(); for (const t of all) t.fn() } }
}

function setup(t, { online = false, values = new Map() } = {}) {
  reset(); markNetworkSuccess()
  const storage = { getItem: k => values.get(k) ?? null, setItem: (k, v) => values.set(k, v), removeItem: k => values.delete(k) }
  const nav = { onLine: online }
  for (const [key, value] of [['localStorage', storage], ['navigator', nav]]) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value, writable: true })
    t.after(() => { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key] })
  }
  const week = { id: 'week', athlete_id: 'synthetic-a', sessions: [{ id: 'session', exercises: [{ ...LOEFT }, { ...ANDET }] }] }
  const queue = loadOfflineSets('synthetic-a', storage)
  const p = { enabled: true, athleteId: 'synthetic-a', currentWeek: week, allWeeks: [week],
    exerciseLogs: overlayQueuedSets([], queue, 'synthetic-a'), logInputs: {}, pendingSyncKeys: Object.keys(queue),
    setConfirm: {}, parsePlannedRpe: rpeAf }
  const set = name => value => { p[name] = typeof value === 'function' ? value(p[name]) : value }
  p.setLogInputs = set('logInputs')
  const ref = { current: {} }, noop = () => {}
  const handlers = () => lavSaetSkrivning({ athlete: { id: p.athleteId }, allWeeks: p.allWeeks, currentWeek: p.currentWeek,
    exerciseLogs: p.exerciseLogs, logInputs: p.logInputs, feedbackInputs: {}, setWriteRef: ref,
    setExerciseLogs: set('exerciseLogs'), setLogInputs: p.setLogInputs, setSetConfirm: set('setConfirm'),
    setPendingSyncCount() { p.pendingSyncKeys = Object.keys(loadOfflineSets(p.athleteId, storage)).filter(k => loadOfflineSets(p.athleteId, storage)[k]?.op !== 'delete') },
    setLastLoggedSet: noop, setRestPause: noop,
    // Ordre 4391: som værtens genhentning: serverens rækker plus telefonens kø.
    fetchExerciseLogs() { p.exerciseLogs = overlayQueuedSets([...rows.values()].map(r => ({ ...r })), loadOfflineSets(p.athleteId, storage), p.athleteId) }, setPrToast: noop, setPrToastFading: noop, showFlash: noop })
  p.onLogSet = (...args) => handlers().logDagensPasSet(...args)
  p.onUnskipSet = (...args) => handlers().unskipSet(...args)
  const timers = fakeTimers()
  const root = dom(), view = mountSession(root, () => p, { clock: { Date, setInterval: () => 1, clearInterval: noop }, timers })
  t.after(() => { view.dispose(); markNetworkSuccess() })
  view.controller.start()
  const q = sel => { view.update(); return root.querySelector(sel) }
  const approve = (weight = '85') => { const s = view.controller.state(); return view.controller.approve(s.key,
    { weight, reps: '5', rpe: '', note: '' }, s.selection.stamp) }
  const goOnline = () => { nav.onLine = true; mode('ok'); markNetworkSuccess() }
  return { root, p, view, storage, handlers, timers, q, approve, goOnline }
}
const sendt = id => [...rows.values()].filter(r => !id || r.exercise_id === id).sort((a, b) => a.set_number - b.set_number)
const indtil = async (fn, n = 400) => { for (let i = 0; i < n && !fn(); i++) await vent() }

test('4391: tryk logger alle sæt med det samme; ingen ventetid før skrivningen', async () => {
  const timers = fakeTimers(), skrevet = []
  const ctl = lavAlleSaetKlaret({ timers, gem: s => { skrevet.push(s.setNumber); return true } })
  assert.equal(ctl.tryk(LOEFT, alleSaetForOevelse(LOEFT, [], rpeAf)), true)
  assert.deepEqual(skrevet, [1, 2, 3, 4], 'alle sæt startet i trykket, i rækkefølge')
  assert.equal([...timers.pending.values()][0].ms, 10000, 'kun fortryd-knappens 10 sekunder')
  assert.equal(ctl.besked('lift').tekst, 'Logget i Løft, 4 sæt: 80 kg × 5 · RPE 8.')
  assert.equal(ctl.besked('lift').fortrydbar, true)
  timers.fire()
  assert.equal(ctl.besked('lift').fortrydbar, false, 'efter 10 sekunder er Fortryd væk')
  assert.equal(ctl.fortryd('lift'), false)
})

test('4391: fortryd sletter de skrevne sæt efter deres skrivning, og usendte sæt sendes aldrig', async () => {
  const timers = fakeTimers(), log = []
  const ctl = lavAlleSaetKlaret({ timers, gem: async s => { await vent(); log.push(`gem${s.setNumber}`); return true },
    traek: saet => saet.filter(s => s.setNumber > 2), slet: async s => { log.push(`slet${s.setNumber}`); return true } })
  ctl.tryk(LOEFT, alleSaetForOevelse(LOEFT, [], rpeAf))
  const fortrudt = ctl.fortryd('lift')
  assert.equal(ctl.besked('lift'), null, 'beskeden er væk med det samme')
  assert.equal(await fortrudt, true)
  for (const n of [1, 2]) assert.ok(log.indexOf(`slet${n}`) > log.indexOf(`gem${n}`), `sæt ${n} slettes efter sin skrivning`)
  assert.ok(!log.includes('slet3') && !log.includes('slet4'), 'trukne sæt slettes ikke (de blev aldrig sendt)')
})

test('4391: i passet står sættene som klaret straks i trykket, og passet er på næste øvelse', async t => {
  const f = setup(t, { online: true })
  assert.equal(await f.approve('85'), true)
  f.q('[data-alle-saet-klaret="lift"]').click()
  const s = f.view.controller.state()
  assert.equal(s.next.exercise.id, 'other', 'passet står straks på næste øvelse, før serveren har svaret')
  assert.equal(f.q('[data-alle-saet-besked]').textContent, 'Logget i Løft, 3 sæt: 80 kg × 5 · RPE 8.')
  assert.ok(f.q('[data-alle-saet-fortryd="lift"]'), 'lille Fortryd står')
  assert.equal(f.q('.approve').textContent !== 'Fortryd', true, 'den faste knap godkender næste sæt, ikke Fortryd')
  assert.equal(f.q('.approve').disabled, false, 'næste øvelse kan logges med det samme')
  await indtil(() => sendt('lift').length === 4)
  assert.deepEqual(sendt('lift').map(x => [x.set_number, x.weight, x.reps_completed, x.rpe_planned]), [[1, 85, 5, 8], [2, 80, 5, 8], [3, 80, 5, 8], [4, 80, 5, 8]])
  assert.equal(calls.filter(c => c.op === 'insert').length, 4, 'hvert sæt skrevet én gang')
})

test('4391: fortryd online sletter de netop loggede sæt; passet står straks på sæt 2 igen; sæt 1 er urørt', async t => {
  const f = setup(t, { online: true })
  assert.equal(await f.approve('85'), true)
  f.q('[data-alle-saet-klaret="lift"]').click()
  await vent(1)
  f.q('[data-alle-saet-fortryd="lift"]').click()
  assert.equal(f.view.controller.state().next.setNumber, 2, 'straks tilbage på sæt 2')
  assert.equal(f.view.controller.state().next.exercise.id, 'lift')
  assert.equal(f.q('[data-alle-saet-besked]'), null)
  // Harnessens fetchExerciseLogs er tom; serverens rækker er sandheden, og passet skjuler de slettede imens.
  await indtil(() => sendt('lift').length === 1)
  assert.deepEqual(sendt('lift').map(x => [x.set_number, x.weight]), [[1, 85]], 'kun atletens eget sæt 1 er tilbage på serveren')
  assert.equal(f.view.controller.state().next.setNumber, 2)
  assert.ok(f.q('[data-alle-saet-klaret="lift"]'), 'knappen står igen')
})

test('4391: fortryd blokerer ikke; næste øvelse kan logges, mens Fortryd står', async t => {
  const f = setup(t, { online: true })
  f.q('[data-alle-saet-klaret="lift"]').click()
  assert.equal(f.view.controller.state().next.exercise.id, 'other')
  assert.equal(await f.approve('40'), true, 'næste øvelses sæt 1 godkendes, mens Fortryd står')
  assert.ok(f.q('[data-alle-saet-fortryd="lift"]'), 'Fortryd står stadig')
  await indtil(() => sendt().length === 5)
  assert.equal(sendt('other').length, 1)
})

test('4391: uden net ligger sættene i køen; fortryd i køen gør, at intet sendes, når nettet kommer', async t => {
  const f = setup(t)
  f.q('[data-alle-saet-klaret="lift"]').click()
  assert.equal(f.view.controller.state().next.exercise.id, 'other', 'straks på næste øvelse uden net')
  await indtil(() => orderedOfflineSets('synthetic-a', f.storage).length === 4)
  assert.equal(orderedOfflineSets('synthetic-a', f.storage).length, 4)
  f.q('[data-alle-saet-fortryd="lift"]').click()
  assert.equal(f.view.controller.state().next.exercise.id, 'lift', 'straks tilbage på løftet')
  assert.equal(f.view.controller.state().waitingForNet, 0, 'ingen sæt venter på net')
  await indtil(() => orderedOfflineSets('synthetic-a', f.storage).every(([, e]) => e.op === 'delete'))
  f.goOnline(); await f.handlers().flushOfflineSets()
  assert.equal(sendt('lift').length, 0, 'intet sæt nåede serveren')
  assert.equal(calls.filter(c => c.op === 'insert').length, 0, 'ingen insert')
  assert.equal(orderedOfflineSets('synthetic-a', f.storage).length, 0, 'køen er tom')
})

test('4391: uden net uden fortryd sendes hvert sæt præcis én gang', async t => {
  const f = setup(t)
  f.q('[data-alle-saet-klaret="lift"]').click()
  await indtil(() => orderedOfflineSets('synthetic-a', f.storage).length === 4)
  f.timers.fire()
  assert.equal(f.q('[data-alle-saet-fortryd]'), null, 'Fortryd er væk efter 10 sekunder')
  f.goOnline(); await f.handlers().flushOfflineSets()
  assert.deepEqual(sendt('lift').map(x => x.set_number), [1, 2, 3, 4])
  assert.equal(calls.filter(c => c.op === 'insert').length, 4)
})

test('4391: et nyt tryk under fortrydelsens sletning venter; de nye sæt slettes aldrig af den gamle fortryd', async t => {
  const f = setup(t, { online: true })
  assert.equal(await f.approve('85'), true)
  f.q('[data-alle-saet-klaret="lift"]').click()
  f.q('[data-alle-saet-fortryd="lift"]').click()
  assert.equal(f.q('[data-alle-saet-klaret="lift"]'), null, 'knappen er væk, mens fortryd sletter')
  await indtil(() => f.q('[data-alle-saet-klaret="lift"]'))
  f.q('[data-alle-saet-klaret="lift"]').click()
  await indtil(() => sendt('lift').length === 4 && f.view.controller.state().saving.length === 0)
  await vent(50)
  assert.deepEqual(sendt('lift').map(x => x.set_number), [1, 2, 3, 4], 'andet tryk står fast')
})
