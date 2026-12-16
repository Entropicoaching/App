import test from 'node:test'
import assert from 'node:assert/strict'
import { createDocument, click, elements } from '../../onboarding/firstVisitDom.mjs'
import { createPlanSnapshot } from '../../kostplan/planSnapshot.mjs'

// Ordre 4271: en ny klient logger ind torsdag, og første kostuge starter mandag. Hjem sagde kun "Log mad" og intet om planen
// eller indkøb; klienten skulle selv finde Kost. Nu står én linje om, hvornår planen starter, og én knap til planen og indkøb.
// Uden kommende plan inden for en uge, eller med plan i dag, er Hjem som før.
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
const A = '42710000-0000-4000-8000-000000000001'
const today = '2026-12-10'
const id = n => `42710000-0000-4000-8000-${String(n).padStart(12, '0')}`
const food = (name, kcal, p, c, f) => ({ name, nutrientsPer100g: { energyKcal: kcal, proteinG: p, carbohydrateG: c, fatG: f },
  source: { citation: 'Syntetisk prøve 4271', verification: 'syntetisk' } })
const snapshot = createPlanSnapshot({ goal: 'cut', intensity: 0.5, meals: [
  { name: 'Morgenmad', portions: [{ grams: 100, food: food('Havregryn', 370, 13, 60, 7) }, { grams: 250, food: food('Skyr', 60, 11, 4, 0.2) }] },
  { name: 'Frokost', portions: [{ grams: 200, food: food('Kylling', 110, 23, 0, 2) }, { grams: 250, food: food('Ris', 130, 2.7, 28, 0.3) }] },
  { name: 'Aftensmad', portions: [{ grams: 200, food: food('Laks', 200, 20, 0, 13) }, { grams: 300, food: food('Kartofler', 77, 2, 17, 0.1) }] },
] })
const planTables = fra => ({
  kostplan_v1_plans: [{ id: id(901), athlete_id: A, valid_from: fra, status: 'godkendt' }],
  kostplan_v1_versions: [{ id: id(902), plan_id: id(901), version_no: 1, effective_from: fra, goal: 'cut', intensity: 0.5,
    meals: JSON.parse(JSON.stringify(snapshot.meals)), portion_guidance: null }],
  kostplan_v1_approvals: [{ version_id: id(902), plan_id: id(901), athlete_id: A, approved_at: '2026-12-09T08:00:00.000000Z', approval_kind: 'coach' }],
})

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
const starter = host => elements(host).find(n => n.getAttribute('data-hjem-kostplan-starter') !== null) ?? null

test('4271: ny klient torsdag med første kostuge fra mandag ser startdagen og en knap til planen og indkøb', gate, async () => {
  const faner = []
  const m = await mount({ u5Client: fakeClient(planTables('2026-12-14')), setTab: fane => faner.push(fane) })
  try {
    const linje = starter(m.host)
    assert.ok(linje, 'Hjem siger intet om, at kostplanen starter mandag: ' + m.tekst())
    assert.match(linje.textContent, /Din kostplan starter mandag 14\. dec\.(?!\.)/)
    const knap = elements(m.host).find(n => n.tagName === 'BUTTON' && n.textContent === 'Se planen og køb ind')
    assert.ok(knap, 'ingen knap til planen og indkøb')
    await act(async () => click(m.host, 'Se planen og køb ind'))
    assert.deepEqual(faner, ['kost'])
  } finally { await m.done() }
})

test('4271: plan i dag giver ingen startlinje; Hjem er som før med kosttal', gate, async () => {
  const m = await mount({ u5Client: fakeClient(planTables(today)), setTab() {} })
  try {
    assert.equal(starter(m.host), null)
    assert.match(m.tekst(), /Morgenmad som planlagt/)
  } finally { await m.done() }
})

test('4271: plan om mere end en uge eller ingen plan giver ingen startlinje', gate, async () => {
  for (const tabeller of [planTables('2026-12-21'), {}]) {
    const m = await mount({ u5Client: fakeClient(tabeller), setTab() {} })
    try {
      assert.equal(starter(m.host), null)
      assert.doesNotMatch(m.tekst(), /kostplan starter/i)
    } finally { await m.done() }
  }
})

test('4274: før planen starter står "Se planen og køb ind" over Log mad, og mad er ikke en mangel', gate, async () => {
  const m = await mount({ u5Client: fakeClient(planTables('2026-12-14')), setTab() {} })
  try {
    const knapper = elements(m.host).filter(n => n.tagName === 'BUTTON').map(n => n.textContent)
    const se = knapper.indexOf('Se planen og køb ind'), log = knapper.indexOf('Log mad')
    assert.ok(se >= 0, 'knappen mangler: ' + m.tekst())
    assert.ok(log < 0 || se < log, 'Se planen og køb ind skal stå over Log mad: ' + knapper.join(' | '))
    assert.doesNotMatch(m.tekst(), /Mangler i dag:[^.]*mad/)
  } finally { await m.done() }
})
