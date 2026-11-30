// ORDRE 2619: coachens 7-dages kostrapport vises, selv om vaegtlaesningen er loading eller fejlet.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h, act } from 'react'
import { createRoot } from 'react-dom/client'
import PortalPlan from './kostplan/coach/PortalPlan.mjs'
import CoachKostMaal from './kostMaalKobling.mjs'
import { nutritionDatabase } from './coachNutritionPagination.fixture.mjs'
import { readCoachNutrition } from './coachNutritionRead.mjs'
import { sessionReactDocument } from './session/sessionQuickSetReactDom.mjs'
import { historyFixture, athleteId, coachId, uuid } from './kostplan/dailyReference.fixture.mjs'
import { flush } from './kostplan/coach/activation.fixture.mjs'
const date = '2026-11-05'
const log = { id: 'synthetic-Nov1', athlete_id: athleteId, date: '2026-11-01', meal: 'Synthetic actual meal', kcal: 500, protein: 40, carb: 50, fat: 15 }
async function withRoot(run) {
  const doc = sessionReactDocument(), host = doc.createElement('div'); doc.body.append(host)
  const globals = { window: doc.defaultView, IS_REACT_ACT_ENVIRONMENT: true }
  const prior = new Map(Object.keys(globals).map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]))
  for (const [k, v] of Object.entries(globals)) Object.defineProperty(globalThis, k, { configurable: true, value: v })
  const root = createRoot(host)
  const show = p => act(async () => { root.render(h(PortalPlan, p)); await flush(); await flush() })
  try { await run({ host, show }) }
  finally { try { await act(async () => root.unmount()) } finally { for (const [k, d] of prior) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k] } } }
}

for (const weightStatus of [{ athleteId, state: 'loading' }, { athleteId, state: 'error' }, undefined]) {
  test(`2619: rapporten vises med vaegt ${weightStatus?.state ?? 'ikke laest'}`, async () => {
    const f = historyFixture(); f.plan(1, date); f.version(10, uuid(1), date, 1, 500); f.approve(10, uuid(1), date + 'T12:00:00.000001Z')
    const context = { coachId, day: date, athleteIds: [athleteId] }
    const batch = await readCoachNutrition(nutritionDatabase([log], { goals: [] }).client, context)
    const element = CoachKostMaal({ enabled: true, coachId, athlete: { id: athleteId }, date, today: date,
      session: { user: { id: coachId } }, client: f.client, coachNutrition: batch, readContext: context, weightStatus })
    const portal = element.props.children.find(child => child.type === PortalPlan)
    assert.equal(portal.props.nutritionRead.mealLogs[0].carb, 50)
    assert.equal('weightLogs' in portal.props.nutritionRead, false)
    await withRoot(async ({ host, show }) => {
      await show({ ...portal.props, client: f.client })
      assert.match(host.textContent, /500 kcal registreret/)
      assert.match(host.textContent, /50 g registreret/)
      assert.doesNotMatch(host.textContent, /Vægttrend/)
    })
    assert.equal(f.writes().length, 0)
  })
}
