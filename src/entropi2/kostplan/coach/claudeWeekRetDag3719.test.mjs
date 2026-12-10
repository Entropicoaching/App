// 3719: en aktiveret rettelse ("Ret denne dag") er en ny plan med egen begrundelse. Coachens uge skal vise den, som atleten ser den.
import test from 'node:test'
import assert from 'node:assert/strict'
import { plusDage, weekModel } from './claudeWeekModel.mjs'

const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const athlete = { id: uuid(1), kcal_target: 2800, protein_target: 180 }
const today = '2026-11-16'
const fodevare = { id: 'syntetisk:ris', name: 'Syntetisk ris', basisGrams: 100,
  source: { citation: 'syntetisk', verification: 'syntetisk' },
  nutrientsPer100g: { energyKcal: 280, proteinG: 18, carbohydrateG: 30, fatG: 8 } }
const gammelt = [{ name: 'Gammelt', portions: [{ grams: 1000, food: fodevare }] }]
const rettet = [{ name: 'Rettet', portions: [{ grams: 900, food: fodevare }] }]
const dage = Array.from({ length: 7 }, (_, i) => plusDage(today, i))
const plans = dage.map((date, i) => ({ id: uuid(100 + i), athlete_id: athlete.id, valid_from: date, status: 'forslag' }))
const version = (id, plan, valid, meals, rationale, basis) => ({ id, plan_id: plan, version_no: 1, effective_from: valid, basis_as_of: basis,
  rationale, goal: 'vedligehold', intensity: 0.5, meals, calculation_basis: null, portion_guidance: null })
const uge = plans.map((p, i) => version(uuid(200 + i), p.id, p.valid_from, gammelt, 'Syntetisk uge', today))
const approval = (v, p, at) => ({ version_id: v, plan_id: p, athlete_id: athlete.id, approved_at: at, approval_kind: 'coach' })
const rettelsePlan = { id: uuid(300), athlete_id: athlete.id, valid_from: dage[2], status: 'forslag' }
const rettelseVersion = version(uuid(301), uuid(300), dage[2], rettet, 'Coachen har gennemgået og aktiveret den lokale dagsplan.', dage[2])
const dag = (m, i) => m.days[i].meals[0].name

for (const sendt of [false, true]) {
  test(`aktiveret rettelse vinder over ${sendt ? 'sendt' : 'usendt'} forslag samme dag`, () => {
    const approvals = [approval(uuid(301), uuid(300), '2026-11-17T10:00:00Z'),
      ...(sendt ? uge.map(v => approval(v.id, v.plan_id, '2026-11-16T09:00:00Z')) : [])]
    const m = weekModel({ plans: [...plans, rettelsePlan], versions: [...uge, rettelseVersion], approvals, athlete, today })
    assert.equal(dag(m, 2), 'Rettet')
    assert.equal(m.days[2].state, 'sendt')
    assert.equal(dag(m, 1), 'Gammelt')
    assert.equal(m.days.length, 7)
  })
}

test('en rettelse, der er ældre end sendingen af ugen, tæller ikke', () => {
  const approvals = [approval(uuid(301), uuid(300), '2026-11-15T10:00:00Z'), ...uge.map(v => approval(v.id, v.plan_id, '2026-11-16T09:00:00Z'))]
  const m = weekModel({ plans: [...plans, rettelsePlan], versions: [...uge, rettelseVersion], approvals, athlete, today })
  assert.equal(dag(m, 2), 'Gammelt')
})

test('en usendt rettelse (ingen godkendelse) ændrer ikke ugen', () => {
  const m = weekModel({ plans: [...plans, rettelsePlan], versions: [...uge, rettelseVersion], approvals: [], athlete, today })
  assert.equal(dag(m, 2), 'Gammelt')
})

test('et nyt usendt udkast til ugen (grundlagsdato efter rettelsen) vinder over en ældre rettelse', () => {
  const nyt = uge.map(v => ({ ...v, basis_as_of: '2026-11-20' }))
  const approvals = [approval(uuid(301), uuid(300), '2026-11-17T10:00:00Z')]
  const m = weekModel({ plans: [...plans, rettelsePlan], versions: [...nyt, rettelseVersion], approvals, athlete, today })
  assert.equal(dag(m, 2), 'Gammelt')
  assert.equal(m.days[2].state, 'udkast')
})

test('to rettelser samme dag: den nyeste godkendte vises', () => {
  const plan2 = { ...rettelsePlan, id: uuid(310) }
  const v2 = { ...version(uuid(311), uuid(310), dage[2], gammelt.map(m => ({ ...m, name: 'Nyeste' })), 'Coachen har gennemgået og aktiveret den lokale dagsplan.', dage[2]) }
  const approvals = [approval(uuid(301), uuid(300), '2026-11-17T10:00:00Z'), approval(uuid(311), uuid(310), '2026-11-17T12:00:00Z')]
  const m = weekModel({ plans: [...plans, rettelsePlan, plan2], versions: [...uge, rettelseVersion, v2], approvals, athlete, today })
  assert.equal(dag(m, 2), 'Nyeste')
})

test('en rettelse på en anden dato rører ikke de øvrige dage', () => {
  const approvals = [approval(uuid(301), uuid(300), '2026-11-17T10:00:00Z')]
  const m = weekModel({ plans: [...plans, rettelsePlan], versions: [...uge, rettelseVersion], approvals, athlete, today })
  assert.deepEqual(m.days.map(d => d.meals[0].name), ['Gammelt', 'Gammelt', 'Rettet', 'Gammelt', 'Gammelt', 'Gammelt', 'Gammelt'])
})
