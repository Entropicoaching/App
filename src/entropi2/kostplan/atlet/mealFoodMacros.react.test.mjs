// Real ReactDOM/StrictMode consumers, copied product modules, synthetic data only.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import KostplanAtlet from './KostplanAtlet.mjs'
import { createAthleteDay } from './dayModel.mjs'
import { fixture, athleteId, date } from './daySession.fixture.mjs'
import { mounted, nutrientRows } from './plannedMicronutrients.fixture.mjs'
import { tableNames } from '../coach/activation.fixture.mjs'
import { createFood } from '../foedevarer/index.mjs'
import { supportedPlanSnapshot } from '../sqlSnapshot.mjs'
import { createPlanAdapter } from '../planAdapter.mjs'
import { all, propsOf, tick, button, byKey, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'

// 4163 (Marc 13. dec.): "Fødevaredata for dette måltid" er en tabel med måltidets portion pr. linje
// (gram, kcal, protein, kulhydrat, fedt, fibre) og i alt. Makroerne er planens egne tal pr. 100 g
// ganget med linjens gram; ugyldige tal vises som "?" og udledes aldrig af andre felter.
const literal = '<img src=x onerror="synthetic()">&<b>ordret</b>'
const name = 'Samme syntetiske navn ' + literal
const food = (id, nutrients, citation = 'Syntetisk kilde ' + id) => createFood({
  id, name, preparation: 'Syntetisk tilstand ' + literal,
  source: { citation, verification: 'Syntetisk, ikke verificeret ' + id },
  nutrientsPer100g: nutrients,
})
const first = food('macro-A', { energyKcal: 73.125, proteinG: 0, carbohydrateG: 12.375, fatG: 0.03125, ironMg: 0 },
  'Kilde A ' + literal + ' meget-lang-kilde/'.repeat(110))
const second = food('macro-B', { energyKcal: 999, proteinG: 8.7654, carbohydrateG: 0, fatG: 2.5, calciumMg: 4 })
const legacy = food('macro-legacy', { energyKcal: 115, proteinG: 9, carbohydrateG: 17, fatG: 3 })
const exactLegacy = food('macro-legacy-exact', { energyKcal: 88.875, proteinG: 3.125, carbohydrateG: 4.375, fatG: 5.625 })
const vis = v => v.toLocaleString('da-DK', { maximumFractionDigits: v < 10 ? 1 : 0 })
// [gram, kcal, protein, kulhydrat, fedt, fibre]; syntetiske navne findes ikke i Frida, så fibre er "?".
const portion = (f, grams, g = grams.toLocaleString('da-DK', { maximumFractionDigits: 1 })) => [g, ...['energyKcal', 'proteinG', 'carbohydrateG', 'fatG']
  .map(k => vis(f.nutrientsPer100g[k] * grams / 100)), '?']
const folds = scope => all(scope, 'details').filter(n => n.firstChild?.textContent === 'Fødevaredata for dette måltid')
const lines = scope => all(folds(scope)[0], 'tbody tr')
const cells = line => all(line, 'td').map(n => n.textContent)
const effects = f => JSON.stringify({ plans: f.plan.data, planWrites: f.plan.writes(), logs: f.rows,
  logWrites: f.calls.filter(c => c.action !== 'select'), storage: [...f.values], writes: f.writes })
const reads = f => f.calls.length + f.plan.calls.length
const toggle = async (fold, open) => act(async () => { fold.open = open; fold.dispatch('toggle'); await tick() })
const click = async (host, label) => act(async () => { await propsOf(button(host, label)).onClick(); await tick() })
function seeded() {
  const f = fixture(); f.approve()
  const snapshot = supportedPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: [
    { name: 'Makromåltid', portions: [{ food: first, grams: 17.125 }, { food: second, grams: 275.5 }] },
  ] })
  const current = { ...f.plan.data[tableNames[1]][0], ...snapshot, portion_guidance: 'Bevar råd ' + literal }
  f.plan.data[tableNames[1]][0] = current
  const next = { ...structuredClone(current), id: '30000000-0000-4000-8000-000000000018',
    version_no: 2, effective_from: '2026-11-06' }
  f.plan.data[tableNames[1]].push(next)
  f.plan.data[tableNames[2]].push({ ...f.plan.data[tableNames[2]][0], version_id: next.id })
  return f
}
function legacySeed() {
  const f = fixture(); f.approve()
  const snapshot = supportedPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: [
    { name: 'Makromåltid', portions: [{ food: exactLegacy, grams: 812.125 }, { food: first, grams: 6.0625 }] },
  ] })
  const current = { ...f.plan.data[tableNames[1]][0], ...snapshot, portion_guidance: 'Planråd ' + literal }
  f.plan.data[tableNames[1]][0] = current
  const future = { ...structuredClone(current), id: '30000000-0000-4000-8000-000000000028',
    version_no: 2, effective_from: '2026-11-06' }
  f.plan.data[tableNames[1]].push(future)
  f.plan.data[tableNames[2]].push({ ...f.plan.data[tableNames[2]][0], version_id: future.id })
  return f
}

test('actual normal Today/Future: portion table from plan values, known zero, literal text and no reads or writes on opening', async t => {
  const f = seeded(), ui = await mounted(t, f)
  const daily = nutrientRows(ui.today()), original = effects(f)
  for (const day of [date, '2026-11-06']) {
    if (day !== date) await ui.choose(day)
    const scope = day === date ? ui.today() : ui.future(), fold = folds(scope)[0]
    const [a, b] = lines(scope)
    assert.equal(fold.getAttribute('open'), null)
    assert.ok(propsOf(fold.firstChild).style.minHeight >= 44)
    assert.deepEqual(cells(a), portion(first, 17.125))
    assert.deepEqual(cells(b), portion(second, 275.5))
    assert.equal(all(a, 'th')[0].textContent, name + ' †')
    assert.match(fold.textContent, /findes ikke i Frida/)
    assert.deepEqual(nutrientRows(scope), daily)
    const count = reads(f), before = effects(f)
    await toggle(fold, true); await toggle(all(fold, 'details')[0], true); await toggle(fold, false)
    assert.equal(reads(f), count); assert.equal(effects(f), before)
    assert.equal(all(fold, 'button,input,a,img,b,script').length, 0)
    if (day !== date) assert.deepEqual(all(scope, 'button').map(n => n.textContent), ['Hent planen igen'])
  }
  assert.equal(effects(f), original)
})

test('normal dirty decimal grams: the line follows the grams, day plan values and manual draft stay', async t => {
  const f = seeded(), ui = await mounted(t, f), originalPlans = JSON.stringify(f.plan.data)
  const daily = nutrientRows(ui.today())
  const grams = all(ui.today(), 'input').find(n => n.getAttribute('aria-label')?.endsWith('(g)'))
  await act(async () => { propsOf(grams).onChange({ currentTarget: { value: '8,0625' } }); await tick() })
  const draft = byKey(ui.host, 'field-Måltid'); draft.value = 'Ugemt makrokladde'; draft.dispatch('input', { target: draft })
  assert.deepEqual(cells(lines(ui.today())[0]), portion(first, 8.0625, '8,1'))
  assert.deepEqual(nutrientRows(ui.today()), daily)
  const before = effects(f), count = reads(f)
  await toggle(folds(ui.today())[0], true)
  assert.equal(effects(f), before); assert.equal(reads(f), count)
  await click(ui.today(), 'Spist med rettede gram')
  assert.equal(f.rows.length, 1)
  const stableDraft = byKey(ui.host, 'field-Måltid')
  assert.equal(stableDraft.value, 'Ugemt makrokladde')
  const confirmed = effects(f)
  await ui.choose('2026-11-06'); await ui.choose(date)
  assert.ok(byKey(ui.host, 'field-Måltid') === stableDraft, 'Manual field remains mounted during date browsing')
  assert.equal(effects(f), confirmed); assert.deepEqual(nutrientRows(ui.today()), daily)
  assert.equal(JSON.stringify(f.plan.data), originalPlans)
})

for (const change of ['actor', 'date', 'client', 'OFF', 'unmount']) test('normal food data retires during reload and ignores late answers: ' + change, async t => {
  const f = seeded(), other = fixture(); other.approve()
  const ui = await mounted(t, f)
  assert.deepEqual(cells(lines(ui.today())[0]), portion(first, 17.125))
  let release, held = false
  const gate = new Promise(resolve => { release = resolve }); t.after(() => release())
  f.plan.options.before = c => c.table === tableNames[1] && c.limit !== 0 ? (held = true, gate) : undefined
  let pending
  await act(async () => { pending = propsOf(button(ui.host, 'Hent kostplan igen')).onClick(); await tick() })
  assert.ok(held); assert.equal(folds(ui.host).length, 0)
  if (change === 'actor') ui.props.athlete = { id: 'macro-other-actor' }
  if (change === 'date') ui.props.date = '2026-11-04'
  if (change === 'client') ui.props.client = other.client
  if (change === 'OFF') ui.props.enabled = false
  f.plan.options.before = undefined
  if (change === 'unmount') await act(async () => { ui.root.unmount(); await tick() })
  else await ui.render()
  const text = ui.host.textContent
  await act(async () => { release(); await pending; await tick() })
  assert.equal(ui.host.textContent, text)
  // Ugeoverblikket (4101) viser med vilje ugens øvrige dage; dagens plan må ikke vise det gamle svar.
  assert.ok(!(ui.today()?.textContent ?? '').includes(name))
  assert.equal(f.writes.length + other.writes.length + f.rows.length + other.rows.length, 0)
})

async function consumer(t) {
  const shown = nutrition => ({ id: 'shown-line', name, grams: 313.375,
    kcal100: 115, protein100: 9, carb100: 17, fat100: 3, nutrition })
  const plan = { id: 'macro-plan', revision: 'v1', athlete_id: athleteId, date, active: true,
    meals: [{ id: 'macro-meal', name: 'Syntetisk grænse', foods: [shown(legacy)] }], targets: {} }
  const day = createAthleteDay({ enabled: true, athleteId, date, loadDay: async () => ({ plan, logs: [], eaten: [] }) })
  assert.equal(await day.load(), true); t.after(day.dispose)
  let state = day.snapshot(), listener, calls = 0
  const controller = { snapshot: () => state, subscribe: fn => { listener = fn; return () => { listener = null } },
    load: () => { calls++ }, setGrams: () => { calls++ }, toggleEdit: () => { calls++ }, markEaten: () => { calls++ } }
  const dom = hostFixture(), root = createRoot(dom.host)
  t.after(async () => { try { await act(async () => root.unmount()) } finally { dom.restore() } })
  const render = async enabled => act(async () => { root.render(h(StrictMode, null, h(KostplanAtlet, { enabled, controller }))); await tick() })
  await render(true)
  const update = async (foods, extra = {}) => act(async () => {
    state = { ...state, ...extra, meals: [{ ...state.meals[0], foods }] }; listener(); await tick()
  })
  return { ...dom, shown, update, render, controller, calls: () => calls }
}

test('mounted athlete line: invalid plan fields show "?", never inferred; an invalid snapshot is ignored', async t => {
  const ui = await consumer(t)
  const { nutrition: discarded, ...shown } = ui.shown(legacy)
  assert.ok(discarded)
  const actual = { ...shown, kcal100: 0, protein100: 17.625, carb100: 0.0028125, fat100: 7.125 }
  await ui.update([actual], { eatenCount: 1, pending: true })
  assert.deepEqual(cells(lines(ui.host)[0]), ['313,4', '0', vis(17.625 * 3.13375), vis(0.0028125 * 3.13375), vis(7.125 * 3.13375), '?'])
  const originalValues = cells(lines(ui.host)[0])
  for (const [i, field] of ['kcal100', 'protein100', 'carb100', 'fat100'].entries()) {
    for (const invalid of [null, undefined, NaN, Infinity, -Infinity, -1, '0', '12,5', true, false, {}, []]) {
      await ui.update([{ ...actual, [field]: invalid }])
      const expected = [...originalValues]; expected[i + 1] = '?'
      assert.deepEqual(cells(lines(ui.host)[0]), expected, field + ' ' + String(invalid))
    }
  }
  for (const nutrition of [undefined, null, {}, false, 'legacy', { ...first, name: 'Andet navn' }, { ...first, basisGrams: 1 }]) {
    await ui.update([{ ...actual, nutrition }])
    assert.deepEqual(cells(lines(ui.host)[0]), originalValues)
  }
  await ui.update([{ id: 'name-only', name, grams: '100' }])
  assert.deepEqual(cells(lines(ui.host)[0]), ['100', '?', '?', '?', '?', '?'])
  const html = renderToStaticMarkup(h(KostplanAtlet, { enabled: true, controller: ui.controller }))
  assert.match(html, /&lt;img/); assert.doesNotMatch(html, /<img|<b>|<script|<a /)
  assert.equal(ui.calls(), 0)
})

test('mounted athlete line: reordering and removal keep keyed rows; disabled view is empty', async t => {
  const ui = await consumer(t), a = { ...ui.shown(first), id: 'receipt-A' }, b = { ...ui.shown(second), id: 'receipt-B' }
  await ui.update([a, b], { pending: true })
  const [oldA, oldB] = lines(ui.host)
  await ui.update([b, a])
  assert.ok(lines(ui.host)[0] === oldB, 'Reordering preserves the keyed food line')
  await ui.update([b])
  assert.ok(lines(ui.host)[0] === oldB, 'Removal preserves the remaining keyed food line')
  assert.ok(!lines(ui.host).includes(oldA))
  assert.equal(all(ui.host, 'img,b,script,a').length, 0)
  assert.equal(ui.calls(), 0)
  await ui.render(false); assert.equal(ui.host.textContent, '')
})

test('legacy projection without snapshot: plan values in the table on Today and Future', async t => {
  const f = legacySeed(), stored = JSON.stringify(f.plan.data)
  const plan = await createPlanAdapter({ enabled: true, athleteId, date, client: f.client }).loadActive()
  assert.equal('nutrition' in plan.meals[0].foods[0], false, 'No injected metadata at normal route')
  const ui = await mounted(t, f), original = effects(f)
  for (const day of [date, '2026-11-06']) {
    if (day !== date) await ui.choose(day)
    const scope = day === date ? ui.today() : ui.future()
    assert.deepEqual(cells(lines(scope)[0]), portion(exactLegacy, 812.125, '812,1'))
    assert.equal(cells(all(folds(scope)[0], 'tfoot tr')[0])[1], vis(88.875 * 8.12125 + 73.125 * 0.060625))
  }
  assert.equal(effects(f), original); assert.equal(JSON.stringify(f.plan.data), stored)
})

for (const change of ['actor', 'date', 'client', 'OFF', 'unmount']) test('normal Future retires plan facts and ignores late old response: ' + change, async t => {
  const f = legacySeed(), other = fixture(); other.approve()
  const ui = await mounted(t, f)
  assert.deepEqual(cells(lines(ui.today())[0]), portion(exactLegacy, 812.125, '812,1'))
  let release, held = 0
  const gate = new Promise(resolve => { release = resolve }); t.after(() => release())
  f.plan.options.before = c => c.table === tableNames[1] && c.limit !== 0 ? (held++, gate) : undefined
  await ui.choose('2026-11-06')
  assert.ok(held > 0); assert.equal(folds(ui.future()).length, 0)
  if (change === 'actor') ui.props.athlete = { id: 'plan-other-actor' }
  if (change === 'date') ui.props.date = '2026-11-04'
  if (change === 'client') ui.props.client = other.client
  if (change === 'OFF') ui.props.enabled = false
  f.plan.options.before = undefined
  if (change === 'unmount') await act(async () => { ui.root.unmount(); await tick() })
  else await ui.render()
  const text = ui.host.textContent, before = effects(f), alternate = effects(other)
  // Ugens vitaminer (4163) nævner med vilje ugens fødevarer uden Frida-data; dag og forhåndsvisning må ikke.
  assert.ok(![ui.today(), ui.future()].some(n => n?.textContent.includes(name)), 'Previous shown legacy line is retired; another client may legitimately show its own plan values')
  await act(async () => { release(); await tick(); await tick() })
  assert.equal(ui.host.textContent, text)
  assert.equal(effects(f), before); assert.equal(effects(other), alternate)
  assert.equal(f.rows.length + other.rows.length + f.writes.length + other.writes.length, 0)
})
