import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { CoachTeamRegistrations, teamAthleteLines } from '../tracking/hold/CoachTeam.mjs'
import { coachTeamModel } from './coachTeamModel.mjs'
import { coachHomeModel } from './coachModel.mjs'
import { productionFixture, athleteId } from './coachProductionFixture.mjs'

const model = p => coachTeamModel({ enabled: true, props: p, context: coachHomeModel(p, p.today) })
// Ordre 3742: over loftet bliver aktivitetskilden partial; trainingDays er null og linjen skal stadig stå.
const partial = ({ utenKost } = {}) => {
  const p = productionFixture()
  p.coachActionsStatus.activity.state = 'partial'
  if (utenKost) delete p.coachNutrition
  return p
}
const tekst = 'Træningslog: kunne ikke opgøres fuldt'

test('partial aktivitetskilde med kost: trainingDays er null og atleten bliver på holdet', () => {
  const a = model(partial()).athletes[0]
  assert.equal(a.trainingDays, null)
  assert.equal(a.nutritionDays, 7)
})

test('partial aktivitetskilde uden kost: atleten forsvinder ikke stille', () => {
  const m = model(partial({ utenKost: true }))
  assert.ok(m, 'holdmodel findes')
  assert.equal(m.athletes[0].athleteId, athleteId)
  assert.equal(m.athletes[0].trainingDays, null)
})

test('CoachTeam viser en dansk linje, når trainingDays er null', () => {
  const m = model(partial({ utenKost: true }))
  const html = renderToStaticMarkup(h(CoachTeamRegistrations, { enabled: true, model: m }))
  assert.ok(html.includes(tekst), html)
  const linjer = renderToStaticMarkup(h('div', null, ...teamAthleteLines(m, athleteId)))
  assert.ok(linjer.includes(tekst), linjer)
})

test('komplet kilde og tomt svar giver stadig ingen række', () => {
  const p = productionFixture(); p.coachActionsStatus.activity.rows = []; p.coachNutrition.rows = []
  assert.equal(model(p), null)
})
