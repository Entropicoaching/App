// Ordre 3353: en øvelse uden anbefalet vægt viser "Sidst løftet: X kg" fra seneste log; intet forslag og intet gemt som planlagt.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import EnkelUge from './EnkelUge.mjs'
import { planLinje, planlagteSaet, senesteKg } from './enkelPas.mjs'

const uden = { id: 'e1', name: 'Bænkpres', sets: 3, reps: '5', intensity: 'RPE 8' }
const med = { ...uden, id: 'e2', recommended_weight: 90 }
const historik = { 'bænkpres': [
  { date: '2026-12-05', sets: [{ weight: 77.5, reps: 5 }, { weight: 82.5, reps: 5 }, { weight: 80, reps: 5 }] },
  { date: '2026-11-28', sets: [{ weight: 100, reps: 5 }] },
] }
const rpe = () => 8
const vis = (ex, exerciseHistory) => renderToStaticMarkup(h(EnkelUge, { week: { sessions: [{ id: 's1', title: 'Pas 1', exercises: [ex] }] },
  exerciseLogs: [], exerciseHistory, parsePlannedRpe: rpe, gem: () => true, onRet: () => {} }))

test('seneste kg er det tungeste sæt fra den seneste dag, navn uden forskel på store og små bogstaver', () => {
  assert.equal(senesteKg(historik, 'Bænkpres'), 82.5)
  assert.equal(senesteKg(historik, ' bænkpres '), 82.5)
})
test('ingen log giver intet', () => {
  assert.equal(senesteKg({}, 'Bænkpres'), null)
  assert.equal(senesteKg(undefined, 'Bænkpres'), null)
  assert.equal(senesteKg({ 'bænkpres': [{ date: 'x', sets: [] }] }, 'Bænkpres'), null)
  assert.equal(senesteKg(historik, undefined), null)
})
test('planLinje viser "Sidst løftet: X kg" uden anbefalet vægt', () => {
  assert.equal(planLinje(uden, rpe, historik), '3 sæt × 5 gentagelser · vælg selv vægten · RPE 8 (stop med 2 gentagelser tilbage) · Sidst løftet: 82,5 kg')
  assert.equal(planLinje(uden, rpe), '3 sæt × 5 gentagelser · vælg selv vægten · RPE 8 (stop med 2 gentagelser tilbage)')
})
test('planLinje viser intet ekstra med anbefalet vægt', () => {
  assert.equal(planLinje(med, rpe, { 'bænkpres': historik['bænkpres'] }), '3 sæt × 5 gentagelser · 90 kg · RPE 8 (stop med 2 gentagelser tilbage)')
})
test('enkel visning viser Sidst-linjen kun uden anbefalet vægt', () => {
  assert.match(vis(uden, historik), /Sidst løftet: 82,5 kg/)
  assert.doesNotMatch(vis(uden, {}), /Sidst løftet:/)
  assert.doesNotMatch(vis({ ...med, name: 'Bænkpres' }, historik), /Sidst løftet:/)
})
test('planlagteSaet gemmer stadig tom vægt uden anbefalet vægt', () => {
  const saet = planlagteSaet({ exercises: [uden] }, [], rpe)
  assert.equal(saet.length, 3)
  assert.ok(saet.every(s => s.input.weight === ''))
})
