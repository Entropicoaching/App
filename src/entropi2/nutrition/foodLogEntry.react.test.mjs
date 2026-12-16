// Real ReactDOM/StrictMode, copied product modules, public synthetic DOM and I/O.
// DOM contracts only: no browser, layout, server, database or live acceptance.
// 4294 (Marc 15. dec.: "kode det gamle væk så det hele styres fra et sted"): knappen Log mad og openFoodLog-vejen er
// væk fra ruten (4288). Ruteprøverne prøver nu, at Nyt måltid og Egne tal i Kost i dag logger uden openFoodLog,
// at kladden overlever, og at et tilbageholdt tryk aldrig gemmer i en anden session. mountNutritions egen
// openFoodLog (legacy mountKost) prøves stadig direkte nedenfor.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import Entropi2Kost, { mountKost } from '../Entropi2Kost.mjs'
import { mountNutrition } from './view.mjs'
import { createNutritionController } from './controller.mjs'
import { sessionReactDocument } from '../session/sessionQuickSetReactDom.mjs'
import { detaljerNoegle } from '../kostplan/atlet/kostIDagModel.mjs'
import { fixture, athleteId, date, flush } from '../kostplan/atlet/daySession.fixture.mjs'
import { LOCAL_FOODS } from '../../athlete/lokaleFoedevarer.js'

const key = (host, value) => [...host.querySelectorAll('[data-focus]')].find(n => n.getAttribute('data-focus') === value)
const buttons = host => [...host.querySelectorAll('button')].filter(n => n.textContent === 'Log mad')
// Den direkte mountNutrition (legacy mountKost) har stadig sin egen formular; disse hjælpere bruges kun dér.
const enter = (host, name, value, type = 'input') => {
  const node = key(host, name); assert.ok(node, name)
  node.value = value; node.dispatch(type, { target: node })
}
// Use the synthetic host's public native event surface, letting ReactDOM dispatch
// the real delegated event. No reading or mutation of React's private properties.
const reactEvent = (host, node, type = 'click') => host.dispatch(type, {
  type, target: node, button: 0, bubbles: true, stopPropagation() {},
})
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r }); return { promise, resolve } }
const food = { id: 'own-synthetic-food', name: 'Egen syntetisk skål', isCustom: true,
  unit_label: 'skål', unit_grams: 60, kcal100: 121, protein100: 10, carb100: 12, fat100: 3 }
const foods = [food, ...LOCAL_FOODS]
const manualKeys = ['Måltid', 'Energi (kcal)', 'Protein (g)', 'Kulhydrat (g)', 'Fedt (g)'].map(s => 'field-' + s)
const draft = host => [...manualKeys, 'food-search', 'food-choice', 'field-Mængde', 'unit-choice'].map(k => key(host, k)?.value)

async function route(t, options = {}) {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(date + 'T12:00:00Z') })
  const f = fixture(options); if (options.approved) f.approve()
  // 1899: Frida-valget står i laget Vis detaljer; prøven kører med laget åbent (huskes på enheden).
  f.values.set(detaljerNoegle(athleteId), '1')
  let storageReads = 0, today = date
  const get = f.storage.getItem; f.storage.getItem = k => { storageReads++; return get(k) }
  const doc = sessionReactDocument(), host = doc.createElement('div'); doc.body.append(host)
  const replacements = { window: doc.defaultView, IS_REACT_ACT_ENVIRONMENT: true, localStorage: f.storage }
  const originals = new Map(Object.keys(replacements).map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]))
  for (const [k, value] of Object.entries(replacements)) Object.defineProperty(globalThis, k, { configurable: true, value })
  const props = { enabled: true, athlete: { id: athleteId }, date, client: f.client, foods,
    currentDay: () => today, weightLogs: [], weightStatus: { athleteId, state: 'ready' } }
  const root = createRoot(host)
  const show = () => act(async () => { root.render(h(StrictMode, null, h(Entropi2Kost, props))); await flush(); await flush() })
  t.after(async () => {
    try { await act(async () => root.unmount()) }
    finally {
      for (const [k, descriptor] of originals) {
        if (descriptor) Object.defineProperty(globalThis, k, descriptor); else delete globalThis[k]
      }
      t.mock.timers.reset()
    }
  })
  await show()
  const count = () => [f.calls.length, f.plan.calls.length, f.writes.length, storageReads, f.plan.writes().length]
  return { f, doc, host, props, root, show, count, setDay: day => { today = day },
    press: node => act(async () => { reactEvent(host, node || buttons(host)[0]); await flush() }) }
}


const reactProps = node => node[Object.keys(node).find(k => k.startsWith('__reactProps$'))]
const ramme = host => [...host.querySelectorAll('[data-kost-i-dag-ramme]')][0]
const nyt = host => [...host.querySelectorAll('input')].find(n => n.getAttribute('aria-label') === 'Nyt måltid')
const gruppe = host => [...host.querySelectorAll('[data-egne-tal]')][0]
const egneNavne = ['Måltid', 'Energi (kcal)', 'Protein (g)', 'Kulhydrat (g)', 'Fedt (g)']
const egneFelt = (host, navn) => [...(gruppe(host)?.querySelectorAll('label') ?? [])].find(n => n.textContent.startsWith(navn))?.querySelectorAll('input')[0]
const kladde = host => [nyt(host)?.value, ...egneNavne.map(navn => egneFelt(host, navn)?.value)]
const knap = (host, tekst) => [...host.querySelectorAll('button')].find(n => n.textContent === tekst)
const skriv = (node, value) => act(async () => { assert.ok(node); reactProps(node).onChange({ currentTarget: { value } }); await flush() })
const tryk = (node, n = 4) => act(async () => { assert.ok(node); await reactProps(node).onClick(); for (let i = 0; i < n; i++) await flush() })
const inserts = r => r.f.calls.filter(c => c.action === 'insert')
async function egneTal(host, values) {
  await skriv(nyt(host), values[0])
  await tryk([...host.querySelectorAll('button')].find(n => /^(Egne tal|Ikke fundet: notér med egne tal)$/.test(n.textContent)), 1)
  for (const [i, navn] of egneNavne.entries()) if (i > 0) await skriv(egneFelt(host, navn), values[i])
  return knap(host, 'Log egne tal')
}

for (const approved of [false, true]) {
  test('4294 normal StrictMode route: no Log mad and no openFoodLog; Nyt måltid and Egne tal log one row with zero I/O before Log, plan=' + approved, async t => {
    const r = await route(t, { approved }), { host } = r
    assert.equal(buttons(host).length, 0, 'Log mad er væk')
    for (const gammel of ['log-form', 'field-Måltid', 'food-search', 'food-choice', 'save']) assert.equal(key(host, gammel), undefined, gammel)
    assert.equal(ramme(host).getAttribute('data-kost-i-dag-ramme'), 'vist')
    assert.ok(nyt(host))
    const before = r.count()
    const log = await egneTal(host, ['Kladde <&>', '120', '12,5', '0', '2,5'])
    assert.deepEqual(r.count(), before, 'skrivning i kladden giver ingen I/O')
    assert.deepEqual(kladde(host), ['Kladde <&>', 'Kladde <&>', '120', '12,5', '0', '2,5'])
    await tryk(log, 12)
    assert.deepEqual(inserts(r).map(c => [c.value.meal, c.value.kcal, c.value.protein, c.value.date]), [['Kladde <&>', 120, 12.5, date]])
    assert.equal(gruppe(host), undefined, 'Egne tal lukker efter gem')
    // Frida-valget bliver i laget.
    assert.ok(key(host, 'enable-frida-log'))
  })
}

// 4294: mens planen hentes, viser Kost i dag "Henter"; Nyt måltid står, når dagen er hentet. Kladden overlever så vægtprops og en ny planlæsning.
test('4294 normal route: the Nyt måltid draft survives weight props and a delayed plan reload', async t => {
  let plan = deferred(), r = await route(t, { approved: true, before: () => plan.promise })
  t.after(() => plan.resolve())
  const { host } = r
  await act(async () => { plan.resolve(); await flush(); await flush() })
  await egneTal(host, ['Kladde <&>', '12,5', '', '0', '2,5'])
  const before = kladde(host), tracker = host.querySelectorAll('[data-entropi2-kost]')[0]
  r.props.weightInput = '73,5'; await r.show(); assert.deepEqual(kladde(host), before)
  plan = deferred()
  const igen = [...host.querySelectorAll('button')].find(n => n.textContent === 'Hent kostplan igen')
  if (igen) await act(async () => { reactProps(igen).onClick(); await flush() })
  await act(async () => { plan.resolve(); await flush(); await flush() })
  assert.deepEqual(kladde(host), before); assert.equal(host.querySelectorAll('[data-entropi2-kost]')[0], tracker)
  assert.equal(r.f.rows.length + r.f.writes.length + r.f.plan.writes().length, 0)
})

test('4294 normal route: a failed plan read does not prevent Nyt måltid', async t => {
  const r = await route(t, { before: () => { throw Error('Synthetic plan read unavailable') } })
  assert.match(r.host.textContent, /Kostplanen kunne ikke hentes/)
  await tryk(await egneTal(r.host, ['Syntetisk uden plan', '200', '10', '20', '5']), 12)
  assert.deepEqual(inserts(r).map(c => c.value.meal), ['Syntetisk uden plan'])
})

test('4294 normal route: a future date hides Kost i dag, keeps the draft and blocks a retained Log; returning logs once', async t => {
  const r = await route(t), { host } = r
  const retained = reactProps(await egneTal(host, ['Kladde fremtid', '150', '10', '15', '5'])).onClick
  const saved = kladde(host), select = [...host.querySelectorAll('select')].find(n => n.getAttribute('aria-label') === 'Vælg plandato')
  await act(async () => { reactProps(select).onChange({ currentTarget: { value: '2026-11-06' } }); await flush() })
  assert.equal(ramme(host).getAttribute('data-kost-i-dag-ramme'), 'skjult')
  assert.equal(ramme(host).getAttribute('hidden') !== null, true); assert.equal(ramme(host).getAttribute('inert') !== null, true)
  const before = r.count()
  await act(async () => { retained(); for (let i = 0; i < 6; i++) await flush() })
  assert.deepEqual(r.count(), before, 'et tilbageholdt tryk gemmer intet under en kommende dag')
  assert.deepEqual(kladde(host), saved)
  await act(async () => { reactProps(select).onChange({ currentTarget: { value: date } }); await flush() })
  assert.equal(ramme(host).getAttribute('data-kost-i-dag-ramme'), 'vist')
  assert.deepEqual(kladde(host), saved)
  await tryk(knap(host, 'Log egne tal'), 12)
  assert.deepEqual(inserts(r).map(c => c.value.meal), ['Kladde fremtid'])
})

for (const replacement of ['OFF', 'owner', 'date', 'client', 'unmount', 'midnight', 'currentDay']) {
  test('4294 normal route: a retained Log egne tal cannot write after ' + replacement, async t => {
    const r = await route(t), { host } = r
    const retained = reactProps(await egneTal(host, ['Syntetisk tilbageholdt', '100', '10', '12', '2'])).onClick
    const other = fixture()
    if (replacement === 'OFF') r.props.enabled = false
    if (replacement === 'owner') r.props.athlete = { id: 'other-synthetic-athlete' }
    if (replacement === 'date') r.props.date = '2026-11-06'
    if (replacement === 'client') r.props.client = other.client
    if (replacement === 'midnight') t.mock.timers.setTime(new Date('2026-11-06T12:00:00Z').getTime())
    if (replacement === 'currentDay') r.setDay('2026-11-06')
    if (replacement === 'unmount') await act(async () => r.root.render(null))
    else await r.show()
    await act(async () => { retained(); for (let i = 0; i < 12; i++) await flush() })
    assert.equal(inserts(r).length + other.calls.filter(c => c.action === 'insert').length, 0)
    assert.equal(r.f.rows.length + other.rows.length, 0)
  })
}

test('4294 normal route: while a Nyt måltid save is busy a second Log does nothing; one row after release', async t => {
  const gate = deferred(), r = await route(t, { beforeLog: c => c.action === 'insert' ? gate.promise : undefined })
  t.after(() => gate.resolve())
  const { host } = r
  await tryk(await egneTal(host, ['Synthetic meal', '100', '10', '12', '2']))
  await egneTal(host, ['Synthetic meal 2', '100', '10', '12', '2'])
  const busy = knap(host, 'Gemmer…')
  assert.ok(busy); assert.equal(busy.getAttribute('disabled') !== null, true)
  await tryk(busy)
  await act(async () => { gate.resolve(); for (let i = 0; i < 12; i++) await flush() })
  assert.deepEqual(inserts(r).map(c => c.value.meal), ['Synthetic meal'])
  assert.equal(egneFelt(host, 'Måltid')?.value, 'Synthetic meal 2', 'den anden kladde står stadig')
})

async function direct(t, options = {}) {
  let day = date, imports = 0, reads = 0, writes = 0, saves = 0
  const doc = sessionReactDocument(), host = doc.createElement('div'); doc.body.append(host)
  const c = createNutritionController({ enabled: true, athlete: { id: athleteId }, date, foods,
    currentDay: () => day, loadFridaFoods: () => { imports++; throw Error('Unexpected opt-in') },
    storage: { getItem() { reads++; return null }, setItem() { writes++ } },
    contracts: { load: async () => [], save: async () => { saves++; return true }, ...options.contracts } })
  const cleanup = mountNutrition(host, c, { clock: () => new Date(date + 'T12:00:00Z') })
  t.after(cleanup); await flush()
  return { host, doc, c, cleanup, setDay: value => { day = value }, count: () => [imports, reads, writes, saves] }
}

test('public cleanup: same function API, no implicit import/I/O, safe fallback, dirty values and source folds retained', async t => {
  const r = await direct(t), { host, cleanup, doc } = r
  assert.equal(typeof cleanup, 'function'); assert.equal(typeof cleanup.updateWeight, 'function')
  const before = r.count(), forms = [...host.querySelectorAll('form')]
  assert.equal(cleanup.openFoodLog(), true); assert.equal(doc.activeElement, key(host, 'food-search'))
  enter(host, manualKeys[0], 'Syntetisk kladde'); enter(host, 'field-Mængde', '17,5')
  const saved = draft(host)
  cleanup.openFoodLog(); assert.deepEqual([...host.querySelectorAll('form')], forms)
  cleanup.updateWeight({ weightInput: '77' }); assert.deepEqual(draft(host), saved)
  key(host, 'food-search').remove()
  assert.equal(cleanup.openFoodLog(), true); assert.equal(doc.activeElement, key(host, manualKeys[0]))
  assert.deepEqual(r.count(), before)
})

for (const revoked of ['hidden', 'inert', 'readOnly', 'disabled', 'missing-form', 'foreign-root', 'disposed', 'currentDay']) {
  test('public cleanup: fails closed for ' + revoked, async t => {
    const r = await direct(t), { host, doc, cleanup } = r
    const manual = key(host, 'log-form'), foreign = doc.createElement('input'); doc.body.append(foreign)
    if (revoked === 'hidden') host.hidden = true
    if (revoked === 'inert') host.inert = true
    if (revoked === 'readOnly') host.readOnly = true
    if (revoked === 'disabled') host.disabled = true
    if (revoked === 'missing-form') manual.remove()
    if (revoked === 'foreign-root') host.replaceChildren(doc.createElement('div'))
    if (revoked === 'disposed') r.c.dispose()
    if (revoked === 'currentDay') r.setDay('2026-11-06')
    foreign.focus(); const before = r.count()
    assert.equal(cleanup.openFoodLog(), false)
    assert.equal(!!manual.open, false); assert.equal(doc.activeElement, foreign); assert.deepEqual(r.count(), before)
  })
}

test('public cleanup: pending/load-error/readonly and same-host replacement cannot acquire a different form', async t => {
  const gate = deferred(), r = await direct(t, { contracts: { load: () => gate.promise } })
  assert.equal(r.cleanup.openFoodLog(), false)
  gate.resolve([]); await flush(); assert.equal(r.cleanup.openFoodLog(), true)
  const newer = createNutritionController({ enabled: true, athlete: { id: 'synthetic-new-owner' }, date, foods,
    currentDay: () => date, contracts: { load: async () => [] } })
  const second = mountNutrition(r.host, newer, { clock: () => new Date(date + 'T12:00:00Z') }); t.after(second); await flush()
  // Existing view preserves the old disclosure state on a host redraw.
  // Close the new owner's fold explicitly before exercising the stale method.
  const fold = key(r.host, 'log-form'); fold.open = false
  assert.equal(!!fold.open, false)
  assert.equal(r.cleanup.openFoodLog(), false); assert.equal(!!fold.open, false)
  assert.equal(second.openFoodLog(), false) // no existing writer
})

test('legacy direct mountKost retains cleanup/updateWeight and uses the same view entry', async t => {
  const doc = sessionReactDocument(), host = doc.createElement('div'); doc.body.append(host)
  t.mock.timers.enable({ apis: ['Date'], now: new Date(date + 'T12:00:00Z') })
  const f = fixture(), cleanup = mountKost(host, { athlete: { id: athleteId }, date, client: f.client, foods,
    storage: f.storage }, { current: { currentDay: () => date } })
  t.after(cleanup); await flush()
  assert.equal(typeof cleanup, 'function'); assert.equal(typeof cleanup.updateWeight, 'function')
  assert.equal(cleanup.openFoodLog(), true)
  assert.equal(doc.activeElement, key(host, 'food-search'))
  cleanup(); assert.equal(cleanup.openFoodLog(), false)
})



test('4294 normal route: Frida opt-in in the layer; Frida foods are then found under Nyt måltid and the portion survives prop updates and is logged once', async t => {
  const r = await route(t), { host } = r
  const vaelg = () => [...host.querySelectorAll('button')].filter(n => (n.getAttribute('aria-label') ?? '').startsWith('Vælg '))
  await act(async () => {
    key(host, 'enable-frida-log').dispatch('click')
    for (let i = 0; i < 40 && key(host, 'enable-frida-log')?.disabled; i++) await flush()
  })
  assert.equal(key(host, 'enable-frida-log'), undefined)
  await skriv(nyt(host), 'Jordbær')
  assert.ok(vaelg().length > 0, [...host.querySelectorAll('button')].map(n => n.getAttribute('aria-label') || n.textContent).join(' | '))
  await tryk(vaelg()[0])
  const maengde = () => [...host.querySelectorAll('input')].find(n => (n.getAttribute('aria-label') ?? '').startsWith('Mængde '))
  await skriv(maengde(), '31,75')
  const counts = r.count()
  r.props.weightInput = '72'; await r.show()
  assert.equal(maengde()?.value, '31,75')
  assert.deepEqual(r.count(), counts)
  await tryk([...host.querySelectorAll('button')].find(n => n.textContent.startsWith('Log ·')), 12)
  assert.equal(inserts(r).length, 1); assert.match(inserts(r)[0].value.meal, /Jordbær/i)
})

test('4294 normal route: a throwing day provider hides Kost i dag without losing the draft; a retained Log writes nothing; recovery logs once', async t => {
  const r = await route(t), { host } = r
  let throwing = false
  r.props.currentDay = () => { if (throwing) throw Error('Synthetic entry day unavailable'); return date }
  await r.show()
  const retained = reactProps(await egneTal(host, ['Bevar kladde ved dagfejl', '90', '9', '9', '1'])).onClick
  const saved = kladde(host)
  throwing = true
  await r.show()
  assert.equal(ramme(host).getAttribute('data-kost-i-dag-ramme'), 'skjult')
  const before = r.count()
  await act(async () => { retained(); for (let i = 0; i < 6; i++) await flush() })
  assert.deepEqual(r.count(), before); assert.deepEqual(kladde(host), saved)
  throwing = false; await r.show()
  assert.equal(ramme(host).getAttribute('data-kost-i-dag-ramme'), 'vist'); assert.deepEqual(kladde(host), saved)
  await tryk(knap(host, 'Log egne tal'), 12)
  assert.deepEqual(inserts(r).map(c => c.value.meal), ['Bevar kladde ved dagfejl'])
})

test('public cleanup: original JSON scope ownership is checked on every explicit call', async t => {
  const owner = {}, other = {}
  let reference = { owner, athleteId, date, state: 'ready', source: 'profile' }
  const dayTargets = { owner, athleteId, date, snapshot: () => reference }
  const r = await direct(t, { contracts: { dayTargets } })
  assert.equal(r.cleanup.openFoodLog(), true)
  const fold = key(r.host, 'log-form'); fold.open = false
  reference = { ...reference, owner: other }
  const foreign = r.doc.createElement('input'); r.doc.body.append(foreign); foreign.focus()
  assert.equal(r.cleanup.openFoodLog(), false)
  assert.equal(fold.open, false); assert.equal(r.doc.activeElement, foreign)
})


