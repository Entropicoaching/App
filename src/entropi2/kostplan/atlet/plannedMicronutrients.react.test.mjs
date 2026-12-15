import test from 'node:test'
import assert from 'node:assert/strict'
import { seeded, mounted, nutrientFold, nutrientRows, micros, freeze, athleteId, date, all, propsOf, tick, act, h, StrictMode } from './plannedMicronutrients.fixture.mjs'
import { tableNames } from '../coach/activation.fixture.mjs'
import { byKey, hostFixture, button } from '../../nutrition/diaryTemplate.fixture.mjs'
import { createRoot } from 'react-dom/client'
import UpcomingPlan from './UpcomingPlan.mjs'

// 4163 (Marc 13. dec.): tolv stoffer med tal og procent af NNR 2023. Et stof uden tal for en fødevare
// viser summen af resten og nævner fødevaren; kun når ingen fødevare har tallet, står der ukendt.
// Syntetiske fødevarer findes ikke i Frida, så C, A, jod og selen er ukendte her (snapshot har dem ikke).
const labels = { ironMg: 'Jern', calciumMg: 'Calcium', magnesiumMg: 'Magnesium', zincMg: 'Zink', potassiumMg: 'Kalium',
  vitaminDUg: 'D-vitamin', vitaminB12Ug: 'B12-vitamin', folateUg: 'Folat' }
const units = { ironMg: 'mg', calciumMg: 'mg', magnesiumMg: 'mg', zincMg: 'mg', potassiumMg: 'mg', vitaminDUg: 'µg', vitaminB12Ug: 'µg', folateUg: 'µg' }
const vis = (value, unit) => `${value.toLocaleString('da-DK', { maximumFractionDigits: value < 10 ? 1 : 0 })} ${unit}`
const unknown = 'ukendt'
const order = ['D-vitamin', 'B12-vitamin', 'Folat', 'C-vitamin', 'A-vitamin', 'Jern', 'Calcium', 'Magnesium', 'Zink', 'Kalium', 'Jod', 'Selen']
const rowsOf = (grams, override = {}) => Object.fromEntries(order.map(label => {
  const key = Object.keys(labels).find(k => labels[k] === label)
  return [label, key in override ? override[key] : key ? vis(micros[key] * grams / 100, units[key]) : unknown]
}))
const complete = rowsOf(150.5 + 25.25)
const unknownRows = Object.fromEntries(order.map(label => [label, unknown]))
// 4238: for i dag findes de planlagte vitaminer kun som Ugens vitaminer og mineraler (snit pr. plandag) i Ugen;
// "Vitaminer og mineraler i dag" står stadig i Fremtid (UpcomingPlan). Ugens snit er her lig dagens tal, fordi alle plandage er ens.
const ugenFold = host => all(host, 'details').find(n => all(n, 'summary')[0]?.textContent.startsWith('Ugens vitaminer og mineraler'))
const foldRows = fold => Object.fromEntries(all(fold, 'tbody tr').map(tr => [all(tr, 'th')[0].textContent.replace(' ▼ lavt', ''), all(tr, 'td')[0].textContent]))
async function ugenMikro(ui) {
  for (let i = 0; i < 600 && !ugenFold(ui.host); i++) await act(async () => { await new Promise(resolve => setTimeout(resolve, 5)); await tick() })
  const fold = ugenFold(ui.host); assert.ok(fold, 'Ugens vitaminer og mineraler ' + ui.host.textContent.slice(0, 300)); return fold
}
const cards = host => all(host, 'button').filter(n => n.getAttribute('data-maaltid-kort') !== null)
const openCard = async (ui, index) => {
  await ugenMikro(ui)
  await act(async () => { await propsOf(cards(ui.host)[index]).onClick(); await tick() })
}
const backToWeek = async ui => act(async () => {
  await propsOf(all(ui.host, 'button').find(n => n.getAttribute('data-tilbage') !== null)).onClick(); await tick()
})
const click = async (host, label) => {
  const node = button(host, label); assert.ok(node, label)
  await act(async () => { await propsOf(node).onClick(); await tick() })
}
const sideEffects = f => ({ plan: f.plan.writes().length, storage: f.writes.length,
  diary: f.calls.filter(c => c.action !== 'select').length, rows: f.rows.length })

for (const kind of ['complete', 'zero', 'partial', 'missing']) test('actual mounted route Ugen (today) and selected Future: ' + kind + ', fractional grams, explicit units, collapsed native disclosure and no display writes', async t => {
  const f = seeded(kind), original = JSON.stringify(f.plan.data), ui = await mounted(t, f)
  for (const selected of [date, '2026-11-06']) {
    let scope, fold
    if (selected === date) { fold = await ugenMikro(ui); scope = ui.host } else { await ui.choose(selected); scope = ui.future(); fold = nutrientFold(scope) }
    assert.ok(scope); assert.ok(fold)
    assert.equal(fold.getAttribute('open'), null)
    assert.ok(propsOf(all(fold, 'summary')[0]).style.minHeight >= 44)
    if (selected === date) assert.match(fold.textContent, /Snit pr\. dag af planens \d dage i ugen, sammenlignet med de nordiske anbefalinger/)
    else {
      assert.match(fold.textContent, /Planlagte mængder for dagen, sammenlignet med de nordiske anbefalinger/)
      assert.match(fold.textContent, /Rettede gram og spist-markeringer ændrer ikke/)
    }
    const expected = kind === 'missing' ? unknownRows
      : kind === 'partial' ? { ...complete, Jern: 'mindst ' + vis(micros.ironMg * 150.5 / 100, 'mg') }
      : kind === 'zero' ? rowsOf(0) : complete
    assert.deepEqual(foldRows(fold), expected)
    assert.match(fold.textContent, kind === 'missing' ? /Mangler data i Frida: Syntetisk mad \(alle stoffer\); Syntetisk mad 2 \(alle stoffer\)/
      : kind === 'partial' ? /Syntetisk mad 2 \(C-vitamin, A-vitamin, Jern, Jod, Selen\)/ : /Syntetisk mad \(C-vitamin, A-vitamin, Jod, Selen\)/)
    assert.match(fold.textContent, /nord2023-003/)
    assert.doesNotMatch(fold.textContent, /RDA|tilskud|dosis/)
    assert.match(scope.textContent, /Væske og timing.*<b>Coachens ord<\/b>/s)
    assert.equal(all(scope, 'b').length, 0)
    const count = f.plan.calls.length, logs = f.calls.length, effects = sideEffects(f)
    await act(async () => { fold.open = true; fold.dispatch('toggle'); await tick() })
    assert.equal(f.plan.calls.length, count); assert.equal(f.calls.length, logs); assert.deepEqual(sideEffects(f), effects)
    if (selected !== date) {
      assert.equal(all(scope, 'input,form').length, 0)
      assert.deepEqual(all(scope, 'button').map(n => n.textContent), ['Hent planen igen'])
      await click(scope, 'Hent planen igen')
      assert.deepEqual(nutrientRows(ui.future()), expected)
    }
  }
  assert.equal(JSON.stringify(f.plan.data), original)
  assert.deepEqual(sideEffects(f), { plan: 0, storage: 0, diary: 0, rows: 0 })
})

test('actual mounted Ugen (today) and Future: a single unknown nutrient keeps the known sum and names the food', async t => {
  const f = seeded(), ui = await mounted(t, f)
  for (const key of Object.keys(labels)) {
    for (const index of [0, 1]) {
      const v = structuredClone(f.plan.data[tableNames[1]][index])
      Object.assign(v.meals[1].portions[0].food.nutrientsPer100g, micros)
      v.meals[1].portions[0].food.nutrientsPer100g[key] = null
      f.plan.data[tableNames[1]][index] = freeze(v)
    }
    // Ugen læser planen igen, når atleten skifter og vender tilbage.
    await ui.choose(date)
    ui.props.athlete = { id: 'synthetic-other' }; await ui.render()
    ui.props.athlete = { id: athleteId }; await ui.render()
    const known = { ...complete, [labels[key]]: 'mindst ' + vis(micros[key] * 150.5 / 100, units[key]) }
    for (let i = 0; i < 100 && ugenFold(ui.host) && foldRows(ugenFold(ui.host))[labels[key]] !== known[labels[key]]; i++) await act(async () => { await new Promise(resolve => setTimeout(resolve, 5)); await tick() })
    assert.deepEqual(foldRows(await ugenMikro(ui)), known, key)
    assert.match(ugenFold(ui.host).textContent, new RegExp(`Syntetisk mad 2 \\([^)]*${labels[key]}`))
    await ui.choose('2026-11-06')
    assert.deepEqual(nutrientRows(ui.future()), known, key)
  }
  assert.deepEqual(sideEffects(f), { plan: 0, storage: 0, diary: 0, rows: 0 })
})

test('actual route: approved plantal stay fixed through edited/eaten grams in Ugens måltid; unsaved tracker draft survives future browsing', async t => {
  const f = seeded(), original = JSON.stringify(f.plan.data), ui = await mounted(t, f)
  await openCard(ui, 0)
  const gram = all(ui.host, 'input').find(n => n.getAttribute('aria-label') === 'Frokost <syntetisk>: Syntetisk mad (g)')
  await act(async () => { propsOf(gram).onChange({ currentTarget: { value: '12,5' } }); await tick() })
  await click(ui.host, 'Spist med rettede gram')
  assert.equal(f.rows.length, 1); assert.equal(f.rows[0].kcal, 13)
  await backToWeek(ui)
  assert.deepEqual(foldRows(await ugenMikro(ui)), complete)
  assert.equal(all(ui.host, '[data-spist]').length, 1, 'Frokost er markeret som spist i Ugen')
  const tracker = all(ui.host, '[data-entropi2-kost]')[0], field = byKey(ui.host, 'field-Måltid')
  field.value = 'Ugemt manuel kostlog'; field.dispatch('input', { target: field })
  const protein = byKey(ui.host, 'field-Protein (g)'); protein.value = '12,5'; protein.dispatch('input', { target: protein })
  await openCard(ui, 1)
  const second = all(ui.host, 'input').find(n => n.getAttribute('aria-label') === 'Aftensmad: Syntetisk mad 2 (g)')
  await act(async () => { propsOf(second).onChange({ currentTarget: { value: '22,75' } }); await tick() })
  await backToWeek(ui)
  const stableField = byKey(ui.host, 'field-Måltid'), stableProtein = byKey(ui.host, 'field-Protein (g)')
  const calls = f.calls.length, writes = f.writes.length, planWrites = f.plan.writes().length
  await ui.choose('2026-11-06'); assert.deepEqual(nutrientRows(ui.future()), complete)
  assert.ok(all(ui.host, '[data-entropi2-kost]')[0] === tracker, 'Tracker host retained')
  assert.ok(byKey(ui.host, 'field-Måltid') === stableField, 'Manual input retained while browsing'); assert.equal(stableField.value, 'Ugemt manuel kostlog')
  await ui.choose(date); assert.deepEqual(foldRows(await ugenMikro(ui)), complete)
  assert.ok(byKey(ui.host, 'field-Protein (g)') === stableProtein, 'Protein input retained while browsing'); assert.equal(stableProtein.value, '12,5')
  await openCard(ui, 1)
  assert.equal(propsOf(all(ui.host, 'input').find(n => n.getAttribute('aria-label') === 'Aftensmad: Syntetisk mad 2 (g)')).value, '22,75')
  assert.equal(f.calls.length, calls); assert.equal(f.writes.length, writes); assert.equal(f.plan.writes().length, planWrites)
  assert.equal(JSON.stringify(f.plan.data), original)
})

for (const changed of ['date', 'athlete', 'client', 'OFF', 'missing-athlete']) test('actual Ugen owner replacement: late old response cannot leak nutrients after ' + changed, async t => {
  let release, holding = true
  const gate = new Promise(resolve => { release = resolve })
  const f = seeded('complete', { before: call => holding && call.table === tableNames[1] && call.limit !== 0 ? gate : undefined })
  t.after(() => release())
  const ui = await mounted(t, f); assert.equal(ugenFold(ui.host), undefined)
  if (changed === 'date') ui.props.date = '2026-11-04'
  if (changed === 'athlete') ui.props.athlete = { id: 'synthetic-other' }
  if (changed === 'client') ui.props.client = seeded('missing').client
  if (changed === 'OFF') ui.props.enabled = false
  if (changed === 'missing-athlete') ui.props.athlete = null
  holding = false; await ui.render()
  await act(async () => { release(); await tick() })
  for (let i = 0; i < 20; i++) await act(async () => { await new Promise(resolve => setTimeout(resolve, 5)); await tick() })
  // Ugen læser den nye dags uge selv; kun for en ny dato er egne planer fra samme klient et lovligt svar.
  if (ugenFold(ui.host)) assert.deepEqual(foldRows(ugenFold(ui.host)), changed === 'date' ? complete : unknownRows)
  if (['OFF', 'missing-athlete'].includes(changed)) assert.equal(ui.host.textContent, '')
  assert.deepEqual(sideEffects(f), { plan: 0, storage: 0, diary: 0, rows: 0 })
})

for (const changed of ['date', 'athlete', 'client']) test('actual Future owner replacement clears already visible sums and discards delayed old reload after ' + changed, async t => {
  const f = seeded(), other = seeded('missing'), dom = hostFixture(), root = createRoot(dom.host)
  let release, holding = false
  const held = new Promise(resolve => { release = resolve })
  f.plan.options.before = call => holding && call.table === tableNames[1] && call.limit !== 0 ? held : undefined
  const props = { athleteId, today: date, date: '2026-11-06', client: f.client }
  const render = async () => act(async () => { root.render(h(StrictMode, null, h(UpcomingPlan, props))); await tick() })
  t.after(async () => { try { release(); await act(async () => { root.unmount(); await tick() }) } finally { dom.restore() } })
  await render(); assert.deepEqual(nutrientRows(dom.host), complete)
  holding = true
  let pending
  await act(async () => { pending = propsOf(button(dom.host, 'Hent planen igen')).onClick(); await tick() })
  assert.equal(nutrientFold(dom.host), undefined, 'Loading removes prior nutrient section')
  if (changed === 'date') {
    const next = structuredClone(other.plan.data[tableNames[1]][1])
    next.id = '30000000-0000-4000-8000-000000000004'; next.version_no = 3; next.effective_from = '2026-11-07'
    f.plan.data[tableNames[1]].push(freeze(next))
    f.plan.data[tableNames[2]].push({ ...f.plan.data[tableNames[2]][0], version_id: next.id })
    props.date = '2026-11-07'
  }
  if (changed === 'athlete') props.athleteId = 'synthetic-other'
  if (changed === 'client') props.client = other.client
  holding = false
  await render()
  const confirmed = dom.host.textContent
  await act(async () => { release(); await pending; await tick() })
  assert.equal(dom.host.textContent, confirmed)
  if (changed === 'athlete') assert.equal(nutrientFold(dom.host), undefined)
  else assert.deepEqual(nutrientRows(dom.host), unknownRows)
  assert.deepEqual(sideEffects(f), { plan: 0, storage: 0, diary: 0, rows: 0 })
})

test('actual Future reload replaces version nutrients and clears evidence for empty/unavailable/error; guards never invent a total', async t => {
  const f = seeded(), ui = await mounted(t, f)
  await ui.choose('2026-11-06'); assert.deepEqual(nutrientRows(ui.future()), complete)
  const v = structuredClone(f.plan.data[tableNames[1]][1]); v.id = '30000000-0000-4000-8000-000000000004'; v.version_no = 3
  for (const meal of v.meals) for (const portion of meal.portions) Object.assign(portion.food.nutrientsPer100g, { ...micros, ironMg: 0 })
  f.plan.data[tableNames[1]].push(freeze(v))
  f.plan.data[tableNames[2]].push({ ...f.plan.data[tableNames[2]][0], version_id: v.id, approved_at: date + 'T12:00:01Z' })
  await click(ui.future(), 'Hent planen igen'); assert.equal(nutrientRows(ui.future()).Jern, '0 mg')
  assert.match(nutrientFold(ui.future()).textContent, /Jern ▼ lavt/)
  for (const kind of ['unavailable', 'read-error', 'empty']) {
    // A partial schema stays 'unavailable'; a missing plans table is an empty day.
    if (kind === 'unavailable') f.plan.options.missing = tableNames[1]
    if (kind === 'read-error') { f.plan.options.missing = false; f.plan.options.error = '42501' }
    if (kind === 'empty') { f.plan.options.error = null; f.plan.data[tableNames[2]].length = 0 }
    await click(ui.future(), 'Hent planen igen')
    assert.equal(nutrientFold(ui.future()), undefined)
    assert.match(ui.future().textContent, kind === 'unavailable' ? /ikke tilgængelige/ : kind === 'read-error' ? /kunne ikke hentes/ : /ingen godkendt/)
  }
  assert.deepEqual(sideEffects(f), { plan: 0, storage: 0, diary: 0, rows: 0 })
})
