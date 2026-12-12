// Ordre 3945: coachen ser opskrifter og ugens indkoeb. Kun syntetiske raekker, ingen database.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { plusDage, readClaudeWeek } from './claudeWeekModel.mjs'
import { ugeOpskrifterModel, ugeOpskrifterView, praeferenceLinje } from './UgeOpskrifter.mjs'
import { food } from '../atlet/approvedShopping.fixture.mjs'

const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const athlete = { id: uuid(1), kcal_target: 2800, protein_target: 180 }
const D = '2026-12-14'
const linser = food('synthetic:lentils', 'Linser', 'kogte'), ris = food('synthetic:rice', 'Ris', 'tørre')
const meals = [
  { name: 'Morgenmad', portions: [{ grams: 100, food: linser }, { grams: 50, food: ris }] },
  { name: 'Aftensmad', portions: [{ grams: 200, food: ris }] }]
const uge = basis => {
  const plans = Array.from({ length: 7 }, (_, i) => ({ id: uuid(100 + i), athlete_id: athlete.id, valid_from: plusDage(D, i), status: 'forslag' }))
  const versions = plans.map((p, i) => ({ id: uuid(300 + i), plan_id: p.id, version_no: 1, effective_from: p.valid_from,
    basis_as_of: plusDage(D, -2), rationale: 'Syntetisk uge', goal: 'vedligehold', intensity: 0.5, meals, calculation_basis: basis }))
  return { kostplan_v1_plans: plans, kostplan_v1_versions: versions, kostplan_v1_approvals: [] }
}
const klient = data => ({ from: table => {
  const q = { select: () => q, eq: () => q, in: () => q, order: () => q, gte: () => q,
    limit: () => table === 'kostplan_v1_seen' ? { data: [] } : { data: data[table] ?? [] } }
  return q } })
const bygModel = async basis => {
  const data = uge(basis)
  const week = await readClaudeWeek({ client: klient(data), athlete, today: plusDage(D, -1) })
  return ugeOpskrifterModel({ week, versions: data.kostplan_v1_versions, athlete })
}

test('med opskrift_ids: navn, Se opskrift og indkoeb i gram', async () => {
  const model = await bygModel({ opskrift_ids: ['hh-havregroed-skyr', null] })
  const html = renderToStaticMarkup(ugeOpskrifterView(model))
  assert.match(html, /Havregrød med skyr/)
  assert.match(html, /Se opskrift/)
  assert.match(html, /Linser · 100 g/)
  assert.match(html, /Indkøb til ugen i gram/)
  // 7 dage: linser 7 x 100 g, ris 7 x 250 g
  assert.match(html, /Linser: 700 g/); assert.match(html, /Ris: 1750 g/)
  assert.doesNotMatch(html, /Præferencer/)
})

test('uden opskrift_ids: ingen opskriftsliste, indkoebet vises stadig', async () => {
  const model = await bygModel({})
  const html = renderToStaticMarkup(ugeOpskrifterView(model))
  assert.doesNotMatch(html, /Se opskrift/)
  assert.match(html, /Linser: 700 g/)
})

test('ukendt opskrift_id viser ingenting for maaltidet', async () => {
  const model = await bygModel({ opskrift_ids: ['findes-ikke', null] })
  assert.doesNotMatch(renderToStaticMarkup(ugeOpskrifterView(model)), /Se opskrift/)
})

test('praeferencer vises kun naar planen baerer dem', async () => {
  assert.equal(praeferenceLinje({}), null)
  assert.equal(praeferenceLinje({ praeferencer: ['ingen fisk', 'meget ris'] }), 'Præferencer: ingen fisk, meget ris')
  const html = renderToStaticMarkup(ugeOpskrifterView(await bygModel({ praeferencer: ['ingen fisk'] })))
  assert.match(html, /Præferencer: ingen fisk/)
})

test('manglende uge giver intet', () => {
  assert.equal(ugeOpskrifterModel({ week: { state: 'empty' }, versions: [], athlete }), null)
  assert.equal(ugeOpskrifterView(null), null)
})
