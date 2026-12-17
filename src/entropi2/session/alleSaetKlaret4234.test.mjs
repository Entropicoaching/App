// Ordre 4234 (Marc 15. dec.): "Alle sæt klaret" logger resten af øvelsen med planens kg, reps og planlagte RPE,
// viser hvad der logges, kan fortrydes i 10 sekunder og virker uden net som sætlog i dag (4155). Kun syntetiske data.
import './sessionSaveRegister.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mountSession } from './sessionView.mjs'
import { dom } from './a11y-dom.mjs'
import { loadOfflineSets, orderedOfflineSets, overlayQueuedSets } from '../../offlineSetQueue.js'
import { markNetworkSuccess } from '../../offlineSession.js'
import { rows, calls, reset, mode } from './sessionSaveBoundary.mjs'
import { alleSaetForOevelse, alleSaetLinje, lavAlleSaetKlaret } from './alleSaet/alleSaetKlaret.mjs'
import { PAS_LAVET_NOTE } from '../../exerciseProgress.js'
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

function setup(t, { online = false, values = new Map(), readOnly = false } = {}) {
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
  const p = { enabled: true, athleteId: 'synthetic-a', currentWeek: week, allWeeks: [week], readOnly,
    exerciseLogs: overlayQueuedSets([], queue, 'synthetic-a'), logInputs: {}, pendingSyncKeys: Object.keys(queue),
    setConfirm: {}, parsePlannedRpe: rpeAf }
  const set = name => value => { p[name] = typeof value === 'function' ? value(p[name]) : value }
  p.setLogInputs = set('logInputs')
  const ref = { current: {} }, noop = () => {}
  const handlers = () => lavSaetSkrivning({ athlete: { id: p.athleteId }, allWeeks: p.allWeeks, currentWeek: p.currentWeek,
    exerciseLogs: p.exerciseLogs, logInputs: p.logInputs, feedbackInputs: {}, setWriteRef: ref,
    setExerciseLogs: set('exerciseLogs'), setLogInputs: p.setLogInputs, setSetConfirm: set('setConfirm'),
    setPendingSyncCount() { p.pendingSyncKeys = Object.keys(loadOfflineSets(p.athleteId, storage)) },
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
  // Ordre 4391: ingen ventetid før skrivningen; Fortryd-tiden går, og passets kø skriver sættene færdigt.
  const udloeb = async () => {
    timers.fire()
    for (let i = 0; i < 400 && (view.controller.state().saving.length > 0 || (rows.size === 0 && navigator.onLine)); i++) await vent()
    await vent(20)
  }
  const goOnline = () => { nav.onLine = true; mode('ok'); markNetworkSuccess() }
  return { root, p, view, storage, handlers, timers, q, approve, udloeb, goOnline }
}
const sendt = () => [...rows.values()].sort((a, b) => a.set_number - b.set_number)

test('4234: de manglende sæt i øvelsen med planens kg, reps og RPE; loggede og sprungne sæt springes over', () => {
  const logs = [{ exercise_id: 'lift', set_number: 1, weight: 85 }, { exercise_id: 'lift', set_number: 3, skipped: true }]
  const saet = alleSaetForOevelse(LOEFT, logs, rpeAf)
  assert.deepEqual(saet.map(s => s.setNumber), [2, 4])
  assert.deepEqual(saet[0].input, { weight: '80', reps: '5', rpe: '8', note: PAS_LAVET_NOTE })
  assert.equal(alleSaetLinje(saet), '2 sæt: 80 kg × 5 · RPE 8')
  assert.equal(alleSaetLinje(alleSaetForOevelse({ ...LOEFT, recommended_weight: 82.5, intensity: null }, [], rpeAf)), '4 sæt: 82,5 kg × 5')
  assert.equal(alleSaetLinje(alleSaetForOevelse({ ...LOEFT, recommended_weight: null }, [], rpeAf)), '4 sæt: 5 gentagelser · RPE 8')
  assert.deepEqual(alleSaetForOevelse({ ...LOEFT, reps: 'AMRAP' }, [], rpeAf), [], 'uden reps-tal intet at logge')
})

// Ordre 4391: ingen ventetid; alle sæt gives til skriveren i trykket i rækkefølge, Fortryd står i 10 sekunder.
test('4234/4391: sættene gives til skriveren i rækkefølge i selve trykket; fortryd inden 10 sekunder sletter dem', async () => {
  const timers = fakeTimers(), skrevet = [], slettet = []
  const ctl = lavAlleSaetKlaret({ timers, gem: async s => { skrevet.push(s.setNumber); await vent(); return true }, slet: async s => { slettet.push(s.setNumber) } })
  const saet = alleSaetForOevelse(LOEFT, [], rpeAf)
  assert.equal(ctl.tryk(LOEFT, saet), true)
  assert.deepEqual(skrevet, [1, 2, 3, 4])
  assert.equal([...timers.pending.values()][0].ms, 10000)
  assert.equal(ctl.besked('lift').tekst, 'Logget i Løft, 4 sæt: 80 kg × 5 · RPE 8.')
  assert.equal(ctl.tryk(LOEFT, saet), false, 'to tryk giver ikke to job')
  await ctl.fortryd('lift')
  assert.deepEqual(slettet, [1, 2, 3, 4]); assert.equal(ctl.besked('lift'), null)
  ctl.tryk(LOEFT, saet); timers.fire()
  while (ctl.status('lift') === 'gemmer') await vent()
  assert.equal(ctl.besked('lift').tekst, 'Logget i Løft, 4 sæt: 80 kg × 5 · RPE 8.')
  assert.equal(ctl.besked('lift').fortrydbar, false)
})

test('4234: i passet logger "Alle sæt klaret" resten af øvelsen, og passet går videre til næste øvelse', async t => {
  const f = setup(t, { online: true })
  assert.equal(await f.approve('85'), true)
  const knap = f.q('[data-alle-saet-klaret="lift"]')
  assert.ok(knap, 'knappen står ved øvelsen'); assert.equal(knap.textContent, 'Alle sæt klaret')
  knap.click()
  assert.match(f.q('[data-alle-saet-besked]').textContent, /Logget i Løft, 3 sæt: 80 kg × 5 · RPE 8/)
  f.q('[data-alle-saet-fortryd]').click()
  for (let i = 0; i < 400 && !f.q('[data-alle-saet-klaret="lift"]'); i++) await vent()
  assert.equal(sendt().length, 1, 'fortryd: intet nyt sæt tilbage')
  assert.equal(f.view.controller.state().next.setNumber, 2)
  f.q('[data-alle-saet-klaret="lift"]').click()
  await f.udloeb()
  const r = sendt()
  assert.deepEqual(r.map(x => [x.set_number, x.weight, x.reps_completed, x.rpe_planned]), [[1, 85, 5, 8], [2, 80, 5, 8], [3, 80, 5, 8], [4, 80, 5, 8]])
  assert.equal(f.view.controller.state().next.exercise.id, 'other')
  assert.equal(f.q('[data-alle-saet-besked]').textContent, 'Logget i Løft, 3 sæt: 80 kg × 5 · RPE 8.')
})

test('4234: uden net ligger alle sættene i telefonens kø, passet viser dem som ventende og sender dem én gang', async t => {
  const f = setup(t)
  f.q('[data-alle-saet-klaret="lift"]').click()
  await f.udloeb()
  assert.deepEqual(orderedOfflineSets('synthetic-a', f.storage).map(([key]) => key), ['lift_1', 'lift_2', 'lift_3', 'lift_4'])
  assert.equal(calls.filter(c => c.op === 'insert').length, 0, 'intet sendt uden net')
  assert.equal(f.view.controller.state().waitingForNet, 4)
  assert.equal(f.view.controller.state().next.exercise.id, 'other', 'passet står på næste øvelse')
  assert.match(f.q('[data-venter-paa-net]').textContent, /4 sæt venter på net/)
  assert.equal(f.q('[data-alle-saet-besked]').textContent, 'Logget i Løft, 4 sæt: 80 kg × 5 · RPE 8.')
  f.goOnline(); await f.handlers().flushOfflineSets()
  assert.deepEqual(sendt().map(x => [x.set_number, x.weight, x.reps_completed]), [[1, 80, 5], [2, 80, 5], [3, 80, 5], [4, 80, 5]])
  assert.equal(calls.filter(c => c.op === 'insert').length, 4, 'hvert sæt sendt præcis én gang')
})

test('4234: et sæt logget i hånden overskrives ikke af planens tal', async t => {
  const f = setup(t, { online: true })
  assert.equal(await f.approve('90'), true)
  f.q('[data-alle-saet-klaret="lift"]').click()
  await f.udloeb()
  assert.deepEqual(sendt().map(x => [x.set_number, x.weight]), [[1, 90], [2, 80], [3, 80], [4, 80]])
  assert.equal(calls.filter(c => c.op === 'insert').length, 4)
})

test('4234: ingen knap ved skrivebeskyttet pas; låst mens sættene hentes', t => {
  assert.equal(setup(t, { readOnly: true }).q('[data-alle-saet-klaret]'), null)
  const f = setup(t, { online: true })
  f.p.exerciseLogsLoading = true
  assert.equal(f.q('[data-alle-saet-klaret="lift"]').disabled, true)
})

test('4234: det aktuelle sæt står øverst; fremgangsfolden står under registreringen, godkend er fast nederst', async t => {
  const f = setup(t, { online: true })
  f.p.readHovedloeftFremgang = async () => []
  assert.equal(await f.approve('85'), true)
  const fold = f.q('[data-detail="fremgang"]'), form = f.root.querySelector('form')
  assert.ok(fold, 'fremgangsfolden findes'); assert.ok(form, 'registreringen findes')
  const kids = [...form.parentElement.children]
  assert.ok(kids.indexOf(fold) > kids.indexOf(form), 'folden står efter registreringen')
  assert.ok(kids.indexOf(f.root.querySelector('.set-row')) < kids.indexOf(form), '"Sæt N af M" står før registreringen')
  const { sessionStyle } = await import('./sessionStyle.mjs')
  assert.match(sessionStyle, /\.e2-session \.approve \{position:fixed;[^}]*bottom:calc\(12px/)
})

test('4234: Program bruger samme note for et antaget sæt som passet (ingen ny import i ProgramTab, u8d)', async () => {
  const { readFileSync } = await import('node:fs')
  const kilde = readFileSync(new URL('../../athlete/ProgramTab.jsx', import.meta.url), 'utf8')
  assert.ok(kilde.includes(`note: '${PAS_LAVET_NOTE}' } })`), 'ProgramTab skriver PAS_LAVET_NOTE som tekst')
  assert.match(kilde, /data-alle-saet-klaret=\{ex\.id\}/)
})
