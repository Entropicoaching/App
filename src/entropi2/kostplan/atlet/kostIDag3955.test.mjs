// 3955: Kost i dag viser Se opskrift ved planmåltidet, Annuller på ret-knapperne og hele tal i hovedlinjen.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import KostIDag from './KostIDag.mjs'
import { statusLinje } from './kostIDagModel.mjs'
import { athleteId, date, source, setup } from './day.fixture.mjs'

const tracker = { snapshot: () => ({ loaded: true, phase: 'ready', athleteId, date, logs: [], foods: [] }), subscribe: () => () => {} }
const vis = async (value, props = {}) => {
  const { model } = setup(value ? { value } : undefined)
  await model.load()
  return renderToStaticMarkup(h(KostIDag, { tracker, controller: model, athleteId, date, ...props }))
}
const medOpskrift = id => { const value = source(); value.plan.meals[0].opskrift_id = id; return value }

test('fund 5: Se opskrift står ved måltidet med kendt opskrift_id, og kun dér', async () => {
  const html = await vis(medOpskrift('hh-wrap-kylling-hummus'))
  assert.equal((html.match(/data-opskrift="hh-wrap-kylling-hummus"/g) ?? []).length, 1)
  assert.match(html, /Se opskrift/)
  assert.match(html, /Fremgangsmåde/)
})
test('fund 5: uden opskrift_id eller med ukendt id står måltidet som før', async () => {
  assert.doesNotMatch(await vis(), /Se opskrift/)
  assert.doesNotMatch(await vis(medOpskrift('findes-ikke')), /Se opskrift/)
})

const snap = (kcal, protein, plan, profil) => ({ loaded: true, totals: { kcal, protein },
  targets: { kcal: 2623.6, protein: plan }, profileTargets: { kcal: 2623.6, protein: profil } })
test('fund 11: hovedlinjen viser hele tal', () => {
  assert.equal(statusLinje(snap(1234.4, 80.6, 160, 160)), 'I dag 1.234 af 2.624 kcal · 81 af 160 g protein')
})
test('fund 11 (4251): ét proteinmål, aldrig en løs "(mål ...)"', () => {
  const a = statusLinje(snap(0, 0, 159.6, 160.3)), b = statusLinje(snap(0, 0, 150, 160.3))
  assert.match(a, /0 af 160 g protein$/)
  // 4312: planen ligger over 5 % fra coachens mål, så den aktive plan er målet.
  assert.match(b, /0 af 150 g protein$/)
  assert.doesNotMatch(statusLinje(snap(0, 0, 160.3, 160.3)), /mål/)
})
