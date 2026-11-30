// Ordre 2620: coachen ser den aktive plans raad med samme komponent som atleten. Skrivebeskyttet, kun naar der er raad.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createCoachPlan } from './controller.mjs'
import { coachPlanView } from './view.mjs'
import { PlanAdvice } from '../atlet/KostplanAtlet.mjs'
import { syntheticInput } from './syntheticFixture.mjs'

const render = (activePlan, overrides = {}) => {
  const model = createCoachPlan(syntheticInput().options), s = model.snapshot()
  return renderToStaticMarkup(coachPlanView(h, { ...s, activePlan, ...overrides }, model))
}
const active = (portionGuidance, date) => ({ id: 'p', revision: 'v', athlete_id: 'a', date, active: true, portionGuidance })

test('coachen ser den aktive plans raad som atleten, med samme komponent', () => {
  const s = createCoachPlan(syntheticInput().options).snapshot()
  const html = render(active('Spis i ro\n<b>ikke fed</b>', s.date))
  assert.equal(html.includes(renderToStaticMarkup(h(PlanAdvice, { text: 'Spis i ro\n<b>ikke fed</b>' }))), true)
  assert.match(html, /Planens råd<\/h2>/)
  assert.doesNotMatch(html, /<b>ikke fed/)
})

test('ingen raadslinje uden raad eller uden aktiv plan for datoen', () => {
  const s = createCoachPlan(syntheticInput().options).snapshot()
  for (const plan of [active(null, s.date), active('  ', s.date), active('Raad', '2000-01-01'), null])
    assert.doesNotMatch(render(plan), /<h2[^>]*>Planens råd<\/h2>/)
})
