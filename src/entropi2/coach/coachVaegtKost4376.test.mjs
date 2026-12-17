import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { CoachView } from './CoachScreen.mjs'
import { productionFixture, day, athleteId } from './coachProductionFixture.mjs'
import { addCalendarDays } from '../../calendarDate.js'
import { kostUgeTekst } from './kostUge4297.mjs'
import { coachTrackingModel } from './coachTrackingModel.mjs'
import { nutritionBasis, nutritionWeek } from '../kostMaal/nutritionWeek.mjs'

// Ordre 4376: atletkortet viser vægtens snit og ændring mod ugen før og kcal og protein i snit mod målet.
// Kun opdigtede atleter. Rød før (snit og mål stod ikke i linjerne), grøn efter.
const cards = html => [...html.matchAll(/<section aria-label="Dine atleter"[\s\S]*?<\/section>/g)].map(match => match[0])
const meal = (offset, kcal, protein, n = 0) => ({ id: `kost-4376-${offset}-${n}`, athlete_id: athleteId,
  date: addCalendarDays(day, -offset), meal: 'Syntetisk måltid', kcal, protein })
function med(rows, maal = { kcal_target: 2500, protein_target: 160 }) {
  const p = productionFixture()
  p.coachNutrition = { ...p.coachNutrition, rows }
  p.athletes = p.athletes.map(a => a.id === athleteId ? { ...a, ...maal } : a)
  return p
}
const tekst = p => kostUgeTekst(p, p.athletes.find(a => a.id === athleteId), day)
// Tre dage: 2.000 + 2.400 + (1.500 + 1.001) = 6.901 kcal, snit 2.300,33; protein 130 + 150 + 141 = 421 g, snit 140,33.
const tre = [meal(0, 2000, 130), meal(2, 2400, 150), meal(4, 1500, 100), meal(4, 1001, 41, 1)]

test('4376: kcal og protein i snit mod målet, samme snit som Kost & mål', () => {
  const p = med(tre)
  assert.equal(tekst(p), 'Kost: 3 af 7 dage logget, snit 2.300 kcal · 140 g protein, mål 2.500 kcal · 160 g protein')
  const athlete = p.athletes.find(a => a.id === athleteId), week = nutritionWeek({ ...p, athlete, today: day })
  assert.match(week.text, /gns\. 2\.300 kcal \/ 140 g protein/)
  assert.match(cards(renderToStaticMarkup(h(CoachView, p)))[0], /snit 2\.300 kcal · 140 g protein, mål 2\.500 kcal · 160 g protein/)
})

test('4376: uden mål kun snit; med ét mål kun det mål', () => {
  assert.equal(tekst(med(tre, { kcal_target: null, protein_target: null })), 'Kost: 3 af 7 dage logget, snit 2.300 kcal · 140 g protein')
  assert.equal(tekst(med(tre, { kcal_target: null, protein_target: 160 })), 'Kost: 3 af 7 dage logget, snit 2.300 kcal · 140 g protein, mål 160 g protein')
})

test('4376: under 3 loggede dage "for få dage" i stedet for tal; uden logs intet', () => {
  assert.equal(tekst(med([meal(0, 2000, 130)])), 'Kost: 1 af 7 dage logget, for få dage')
  assert.equal(tekst(med([meal(0, 2000, 130), meal(1, 2100, 140)])), 'Kost: 2 af 7 dage logget, for få dage')
  assert.equal(tekst(med([])), null)
  const p = med(tre), athlete = p.athletes.find(a => a.id === athleteId)
  assert.equal(nutritionBasis({ ...p, athlete, today: day }).days.size, 3)
})

const vaegt = points => {
  const p = productionFixture()
  const cardWeight = { athleteId, day, state: 'ready', complete: true, from: addCalendarDays(day, -13), through: day,
    points: points.map(([offset, kg]) => ({ day: addCalendarDays(day, -offset), kg })) }
  return coachTrackingModel(p, { day, logs: { complete: false, rows: [] } }, { id: athleteId }, null, cardWeight).weight
}

test('4376: vægtens snit og ændring mod ugen før', () => {
  // Denne uge 82,3 + 82,2 + 82,1 (snit 82,2), ugen før 82,4 hver dag: 0,2 kg lavere.
  const w = vaegt([[0, 82.1], [1, 82.2], [2, 82.3], [7, 82.4], [8, 82.4], [9, 82.4]])
  assert.equal(w.text, 'Vægttrend: 0,2 kg lavere end ugen før')
  assert.equal(w.snit, '82,2')
  assert.equal(w.deltaKg, -0.2)
  // Under 2 vejedage i en af ugerne: ingen linje (4285's regel), altså heller intet snit.
  assert.equal(vaegt([[0, 82.1], [7, 82.4], [8, 82.4]]), undefined)
})

test('4376: atletkortet viser ændring og snit i én linje over kostlinjen', () => {
  const p = med(tre)
  p.coachAnalysis = { coachId: p.readContext.coachId, day, athleteIds: [athleteId], state: 'ready',
    byAthlete: { [athleteId]: { athleteId, day, state: 'ready', complete: true,
      cardWeight: { athleteId, day, state: 'ready', complete: true, from: addCalendarDays(day, -13), through: day,
        points: [0, 1, 2, 7, 8, 9].map(offset => ({ day: addCalendarDays(day, -offset), kg: offset < 7 ? 81 : 80 })) } } } }
  const card = cards(renderToStaticMarkup(h(CoachView, p)))[0]
  const v = card.indexOf('Vægttrend: 1 kg højere end ugen før, snit 81 kg'), k = card.indexOf('Kost: 3 af 7 dage logget, snit')
  assert.ok(v > 0 && k > v, card)
})
