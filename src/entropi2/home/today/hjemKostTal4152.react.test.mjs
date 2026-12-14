import test from 'node:test'
import assert from 'node:assert/strict'
import { createDocument, click, elements } from '../../onboarding/firstVisitDom.mjs'
import { createPlanSnapshot } from '../../kostplan/planSnapshot.mjs'
import { kostTalLinje } from './kostTalHjem.mjs'
import { tagSeUgen } from '../../kostplan/atlet/seUgenSignal.mjs'

// Ordre 4152 (Marc 13. dec.): kosten står synligt på Hjem: måltider, kcal og protein spist mod planen, også når alt er
// logget, og "Se ugens måltider" åbner Kost rullet frem til Ugen. Ægte React og planAdapter på syntetiske data; intet net.
let React, act, createRoot, TodayCard, missing = false
try {
  React = await import('react'); ({ act } = React)
  ;({ createRoot } = await import('react-dom/client'))
} catch (error) {
  if (error.code !== 'ERR_MODULE_NOT_FOUND' || !/Cannot find package '(react|react-dom)'/.test(error.message)) throw error
  missing = true
}
if (!missing) ({ default: TodayCard } = await import('./TodayCard.mjs'))
const gate = { skip: missing ? 'Kræver ægte React.' : false }
const h = (...a) => React.createElement(...a)
const A = '41520000-0000-4000-8000-000000000001'
const today = '2026-12-07'
const id = n => `41520000-0000-4000-8000-${String(n).padStart(12, '0')}`
const food = (name, kcal, p, c, f) => ({ name, nutrientsPer100g: { energyKcal: kcal, proteinG: p, carbohydrateG: c, fatG: f },
  source: { citation: 'Syntetisk prøve 4152', verification: 'syntetisk' } })
const snapshot = createPlanSnapshot({ goal: 'cut', intensity: 0.5, meals: [
  { name: 'Morgenmad', portions: [{ grams: 100, food: food('Havregryn', 370, 13, 60, 7) }, { grams: 250, food: food('Skyr', 60, 11, 4, 0.2) }] },
  { name: 'Frokost', portions: [{ grams: 200, food: food('Kylling', 110, 23, 0, 2) }, { grams: 250, food: food('Ris', 130, 2.7, 28, 0.3) }] },
  { name: 'Aftensmad', portions: [{ grams: 200, food: food('Laks', 200, 20, 0, 13) }, { grams: 300, food: food('Kartofler', 77, 2, 17, 0.1) }] },
] })
const planTables = () => ({
  kostplan_v1_plans: [{ id: id(901), athlete_id: A, valid_from: '2026-12-07', status: 'godkendt' }],
  kostplan_v1_versions: [{ id: id(902), plan_id: id(901), version_no: 1, effective_from: '2026-12-07', goal: 'cut', intensity: 0.5,
    meals: JSON.parse(JSON.stringify(snapshot.meals)), portion_guidance: null }],
  kostplan_v1_approvals: [{ version_id: id(902), plan_id: id(901), athlete_id: A, approved_at: '2026-12-06T08:00:00.000000Z', approval_kind: 'coach' }],
})
const logget = (...navne) => navne.map((meal, i) => ({ id: id(100 + i), athlete_id: A, date: today, meal, kcal: 650, protein: 45, carb: 70, fat: 15 }))

function fakeClient(tables) {
  return { from(name) {
    const q = { filters: [], select() { return q }, eq(k, v) { q.filters.push(r => r[k] === v); return q },
      gte(k, v) { q.filters.push(r => r[k] >= v); return q }, lte(k, v) { q.filters.push(r => r[k] <= v); return q },
      in(k, v) { q.filters.push(r => v.includes(r[k])); return q }, order() { return q }, limit() { return q },
      then(ok, bad) { return Promise.resolve({ error: null, data: (tables[name] || []).filter(r => q.filters.every(f => f(r))) }).then(ok, bad) } }
    return q
  } }
}
async function mount(props) {
  const doc = createDocument(), host = doc.createElement('div')
  const priorWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', { value: doc.defaultView, configurable: true, writable: true })
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const root = createRoot(host)
  await act(async () => root.render(h(TodayCard, { athlete: { id: A }, today, ...props })))
  for (let i = 0; i < 5; i++) await act(async () => new Promise(r => setTimeout(r, 0)))
  return { host, tekst: () => host.textContent, async done() {
    await act(async () => root.unmount())
    if (priorWindow) Object.defineProperty(globalThis, 'window', priorWindow); else delete globalThis.window
  } }
}
const tal = host => elements(host).find(n => n.getAttribute('data-hjem-kost-tal') !== null)?.textContent ?? null

test('4152: kostTalLinje er måltider, kcal og protein mod planen; uden plan null', () => {
  assert.equal(kostTalLinje({ antal: 4, logget: 1, kcal: 650, kcalMaal: 1650, protein: 40, proteinMaal: 110 }), '1 af 4 måltider · 650 af 1.650 kcal · 40 af 110 g protein')
  assert.equal(kostTalLinje({ antal: 1, logget: 0, kcal: 0, kcalMaal: 2600, protein: 0, proteinMaal: null }), '0 af 1 måltid · 0 af 2.600 kcal')
  assert.equal(kostTalLinje({ antal: 3, logget: 5, kcal: 2100.4, kcalMaal: 2000 }), '3 af 3 måltider · 2.100 af 2.000 kcal')
  assert.equal(kostTalLinje({ antal: 0 }), null)
  assert.equal(kostTalLinje(), null)
})

test('4152: med plan og ét logget måltid står kosttallet på Hjem, og Se ugens måltider åbner Kost med signal', gate, async () => {
  const tabs = [], m = await mount({ u5Client: fakeClient({ ...planTables(), meal_logs: logget('Morgenmad') }), setTab: t => tabs.push(t) })
  try {
    assert.equal(tal(m.host), '1 af 3 måltider · 650 af 1.696 kcal · 45 af 139 g protein')
    assert.match(m.tekst(), /Frokost som planlagt/)
    assert.equal(m.tekst().split('Din kostplan i dag').length - 1, 0) // 4169: tallet står kun i kosttallet
    tagSeUgen()
    await act(async () => { click(m.host, 'Se ugens måltider'); await new Promise(r => setTimeout(r, 0)) })
    assert.deepEqual(tabs, ['kost'])
    assert.equal(tagSeUgen(), true)
    assert.equal(tagSeUgen(), false)
  } finally { await m.done() }
})

test('4152: alt logget: kosttallet og Se ugens måltider står stadig på Hjem', gate, async () => {
  const m = await mount({ u5Client: fakeClient({ ...planTables(), meal_logs: logget('Morgenmad', 'Frokost', 'Aftensmad') }), setTab() {} })
  try {
    assert.equal(tal(m.host), '3 af 3 måltider · 1.950 af 1.696 kcal · 135 af 139 g protein')
    assert.doesNotMatch(m.tekst(), /som planlagt/)
    assert.ok(elements(m.host).some(n => n.tagName === 'BUTTON' && n.textContent === 'Se ugens måltider'))
  } finally { await m.done() }
})

test('4152: uden plan står hverken kosttal eller Se ugens måltider', gate, async () => {
  const m = await mount({ u5Client: fakeClient({ meal_logs: logget('Havregrød') }), setTab() {} })
  try {
    assert.equal(tal(m.host), null)
    assert.doesNotMatch(m.tekst(), /Se ugens måltider/)
  } finally { await m.done() }
})
