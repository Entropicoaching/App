import test from 'node:test'
import assert from 'node:assert/strict'
import { createDocument, elements } from '../../onboarding/firstVisitDom.mjs'
import { createPlanSnapshot } from '../../kostplan/planSnapshot.mjs'
import { statusLinje } from '../../kostplan/atlet/kostIDagModel.mjs'

// Ordre 4249 (kostdag ende til ende): Hjem viste "af 72 g protein", mens Kost i dag viste "af 160 g protein" for samme dag.
// Kost i dag lader coachens proteinmål (athletes.protein_target) vinde over planens (4251); Hjem skal vise det samme mål.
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
const A = '42490000-0000-4000-8000-000000000001'
const today = '2026-12-15'
const id = n => `42490000-0000-4000-8000-${String(n).padStart(12, '0')}`
const food = (name, kcal, p, c, f) => ({ name, nutrientsPer100g: { energyKcal: kcal, proteinG: p, carbohydrateG: c, fatG: f },
  source: { citation: 'Syntetisk prøve 4249', verification: 'syntetisk' } })
const snapshot = createPlanSnapshot({ goal: 'cut', intensity: 0.5, meals: [
  { name: 'Morgenmad', portions: [{ grams: 100, food: food('Havregryn', 370, 13, 60, 7) }, { grams: 250, food: food('Skyr', 60, 11, 4, 0.2) }] },
  { name: 'Frokost', portions: [{ grams: 200, food: food('Kylling', 110, 23, 0, 2) }, { grams: 250, food: food('Ris', 130, 2.7, 28, 0.3) }] },
] })
const tables = {
  kostplan_v1_plans: [{ id: id(901), athlete_id: A, valid_from: today, status: 'godkendt' }],
  kostplan_v1_versions: [{ id: id(902), plan_id: id(901), version_no: 1, effective_from: today, goal: 'cut', intensity: 0.5,
    meals: JSON.parse(JSON.stringify(snapshot.meals)), portion_guidance: null }],
  kostplan_v1_approvals: [{ version_id: id(902), plan_id: id(901), athlete_id: A, approved_at: '2026-12-14T08:00:00.000000Z', approval_kind: 'coach' }],
  meal_logs: [{ id: id(100), athlete_id: A, date: today, meal: 'Morgenmad', kcal: 520, protein: 40, carb: 70, fat: 8 }],
}
function fakeClient() {
  return { from(name) {
    const q = { filters: [], select() { return q }, eq(k, v) { q.filters.push(r => r[k] === v); return q },
      gte(k, v) { q.filters.push(r => r[k] >= v); return q }, lte(k, v) { q.filters.push(r => r[k] <= v); return q },
      in(k, v) { q.filters.push(r => v.includes(r[k])); return q }, order() { return q }, limit() { return q },
      then(ok, bad) { return Promise.resolve({ error: null, data: (tables[name] || []).filter(r => q.filters.every(f => f(r))) }).then(ok, bad) } }
    return q
  } }
}
async function hjemTal(athlete) {
  const doc = createDocument(), host = doc.createElement('div')
  const priorWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', { value: doc.defaultView, configurable: true, writable: true })
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const root = createRoot(host)
  try {
    await act(async () => root.render(h(TodayCard, { athlete, today, u5Client: fakeClient(), setTab() {} })))
    for (let i = 0; i < 5; i++) await act(async () => new Promise(r => setTimeout(r, 0)))
    return elements(host).find(n => n.getAttribute('data-hjem-kost-tal') !== null)?.textContent ?? null
  } finally {
    await act(async () => root.unmount())
    if (priorWindow) Object.defineProperty(globalThis, 'window', priorWindow); else delete globalThis.window
  }
}
const proteinMaal = t => Number(/af ([\d.]+) g protein/.exec(t ?? '')?.[1]?.replace(/\./g, ''))
// Planens protein for de to syntetiske måltider: 13 + 27,5 + 46 + 6,75 g.
const planProtein = 93

// 4330: 4312 ændrede bevidst reglen fra 4251: ligger planen mere end 5 % fra coachens mål, er planen målet i Kost i dag.
// Prøven låste før coachens 160 på Hjem; nu låser den, at Hjem følger Kost i dag i begge tilfælde.
const kostMaal = profil => proteinMaal(statusLinje({ loaded: true, totals: { kcal: 520, protein: 40 }, targets: { kcal: 1500, protein: planProtein }, profileTargets: { kcal: 2600, protein: profil } }))

test('4249/4330: Hjem viser planens proteinmål som Kost i dag, når coachens mål ligger langt fra planen', gate, async () => {
  const tekst = await hjemTal({ id: A, kcal_target: 2600, protein_target: '160' })
  assert.equal(kostMaal(160), planProtein)
  assert.equal(proteinMaal(tekst), planProtein, tekst)
  assert.equal(proteinMaal(tekst), kostMaal(160), `Hjem: ${tekst} / Kost: ${kostMaal(160)}`)
})

test('4249/4330: Hjem viser coachens proteinmål som Kost i dag, når planen ligger inden for 5 %', gate, async () => {
  const tekst = await hjemTal({ id: A, kcal_target: 2600, protein_target: '95' })
  assert.equal(kostMaal(95), 95)
  assert.equal(proteinMaal(tekst), 95, tekst)
})

test('4249: uden coachens proteinmål står planens mål på Hjem som før', gate, async () => {
  const tekst = await hjemTal({ id: A })
  assert.equal(proteinMaal(tekst), planProtein, tekst)
})
