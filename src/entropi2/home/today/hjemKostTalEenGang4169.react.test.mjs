import test from 'node:test'
import assert from 'node:assert/strict'
import { createDocument, click, elements } from '../../onboarding/firstVisitDom.mjs'
import { createPlanSnapshot } from '../../kostplan/planSnapshot.mjs'

// Ordre 4169: kosttallet fra 4152 og den gamle linje "Din kostplan i dag: ..." sagde det samme to gange på Hjem.
// Står kosttallet, er det det ene sted for dagens tal; uden kosttal (ingen plannavne eller ingen plan) er Hjem som før.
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
const A = '41690000-0000-4000-8000-000000000001'
const today = '2026-12-07'
const id = n => `41690000-0000-4000-8000-${String(n).padStart(12, '0')}`
const food = (name, kcal, p, c, f) => ({ name, nutrientsPer100g: { energyKcal: kcal, proteinG: p, carbohydrateG: c, fatG: f },
  source: { citation: 'Syntetisk prøve 4169', verification: 'syntetisk' } })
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

const antal = (tekst, del) => tekst.split(del).length - 1

test('4169: med plan og ét logget måltid står dagens kosttal én gang, og den gamle planlinje er væk', gate, async () => {
  const m = await mount({ u5Client: fakeClient({ ...planTables(), meal_logs: logget('Morgenmad') }), setTab() {} })
  try {
    assert.equal(tal(m.host), '1 af 3 måltider · 650 af 1.696 kcal · 45 af 139 g protein')
    assert.equal(antal(m.tekst(), 'Din kostplan i dag'), 0)
    assert.equal(antal(m.tekst(), '1.696 kcal'), 1)
    assert.equal(antal(m.tekst(), '139 g protein'), 1)
    assert.doesNotMatch(m.tekst(), /af 3 logget/)
    assert.match(m.tekst(), /Frokost som planlagt/)
  } finally { await m.done() }
})

test('4169: med plan og intet logget står tallet én gang, og knappen til næste måltid er der stadig', gate, async () => {
  const m = await mount({ u5Client: fakeClient(planTables()), setTab() {} })
  try {
    assert.equal(tal(m.host), '0 af 3 måltider · 0 af 1.696 kcal · 0 af 139 g protein')
    assert.equal(antal(m.tekst(), 'Din kostplan i dag'), 0)
    assert.equal(antal(m.tekst(), '1.696 kcal'), 1)
    assert.match(m.tekst(), /Morgenmad som planlagt/)
  } finally { await m.done() }
})

test('4169: fri mad står stadig kort under kosttallet, uden den gamle planlinje', gate, async () => {
  const plan = async () => ({ meals: 3, kcal: 1696, friPct: 10, names: ['Morgenmad', 'Frokost', 'Aftensmad'] })
  const m = await mount({ u5Client: fakeClient({ meal_logs: logget('Morgenmad', 'Pizza hos venner') }), u5ReadPlan: plan, setTab() {} })
  try {
    assert.match(tal(m.host), /^1 af 3 måltider · /)
    assert.equal(antal(m.tekst(), '+ 1 fri'), 1)
    assert.equal(antal(m.tekst(), 'Din kostplan i dag'), 0)
    assert.equal(antal(m.tekst(), '1.696 kcal'), 1)
  } finally { await m.done() }
})

test('4169: uden plannavne er der intet kosttal, og planlinjen står som før', gate, async () => {
  const plan = async () => ({ meals: 3, kcal: 2232 })
  const m = await mount({ u5ReadMeals: async () => ({ status: 'ready', today: 0, yesterday: [] }), u5ReadPlan: plan, setTab() {} })
  try {
    assert.equal(tal(m.host), null)
    assert.equal(antal(m.tekst(), 'Din kostplan i dag: 3 måltider, 2.232 kcal.'), 1)
  } finally { await m.done() }
})

test('4169: uden plan er Hjem som før: Log mad, intet kosttal og ingen planlinje', gate, async () => {
  const m = await mount({ u5Client: fakeClient({ meal_logs: logget('Havregrød') }), setTab() {} })
  try {
    assert.equal(tal(m.host), null)
    assert.doesNotMatch(m.tekst(), /kostplan/i)
  } finally { await m.done() }
})
