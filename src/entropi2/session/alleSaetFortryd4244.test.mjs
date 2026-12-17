// Ordre 4244 (fund 1 i 4234-KONTROL): under Fortryd-tiden siger den faste knap Fortryd. Kun syntetiske data.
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

// Ordre 4391 afløser 4244: Fortryd står som sin egen lille knap, og den faste knap godkender altid næste sæt.
test('4244/4391: den faste knap siger aldrig Fortryd; den lille Fortryd fortryder, og bagefter står det næste valg', async t => {
  const f = setup(t, { online: true })
  assert.equal(await f.approve('85'), true)
  assert.equal(f.q('.approve').textContent, 'Som sidste sæt', 'før tryk: det almindelige valg')
  f.q('[data-alle-saet-klaret="lift"]').click()
  assert.notEqual(f.q('.approve').textContent, 'Fortryd', 'under de 10 sekunder godkender den faste knap næste øvelse')
  assert.equal(f.q('[data-approve-fortryd]'), null)
  f.q('[data-alle-saet-fortryd="lift"]').click()
  assert.equal(f.q('[data-alle-saet-besked]'), null, 'den lille knap fortrød')
  for (let i = 0; i < 400 && !f.q('[data-alle-saet-klaret="lift"]'); i++) await vent()
  assert.equal(sendt().length, 1, 'kun det første sæt står tilbage')
  assert.equal(f.q('.approve').textContent, 'Som sidste sæt')
  f.q('[data-alle-saet-klaret="lift"]').click()
  await f.udloeb()
  assert.equal(f.q('[data-alle-saet-fortryd]'), null, 'efter de 10 sekunder er Fortryd væk')
})

test('4244: den faste knap dækker ikke sidste række (padding mindst knap plus sikker zone)', async () => {
  const { readFile } = await import('node:fs/promises')
  const css = await readFile(new URL('./sessionStyle.mjs', import.meta.url), 'utf8')
  const m = /\.e2-session \.frame \{padding-bottom:calc\((\d+)px \+ env\(safe-area-inset-bottom/.exec(css)
  assert.ok(m && Number(m[1]) >= 104, 'frame-padding med sikker zone')
})
