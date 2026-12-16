import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { CoachView } from './CoachScreen.mjs'
import { productionFixture, day, athleteId } from './coachProductionFixture.mjs'
import { addCalendarDays } from '../../calendarDate.js'
import { weeklyReportLines } from './WeeklyReport.mjs'
import { teamAthleteLines } from '../tracking/hold/CoachTeam.mjs'

// Ordre 4302 (Marc 15. dec.: "især når den samme ting opstår 2 gange"): kostdagene står ét sted i atletkortets fold,
// i kostlinjen fra 4297. Kun opdigtede atleter.
const tekst = el => renderToStaticMarkup(h('div', null, el))
const meal = (offset, kcal, n = 0) => ({ id: `kost-${offset}-${n}`, athlete_id: athleteId,
  date: addCalendarDays(day, -offset), meal: 'Syntetisk måltid', kcal, protein: 40 })
const ugen = [meal(6, 2000), meal(5, 1500), meal(5, 1000, 1), meal(3, 2400), meal(1, 2500), meal(0, 2350)]
const render = rows => { const p = productionFixture(); p.coachNutrition = { ...p.coachNutrition, rows }; return renderToStaticMarkup(h(CoachView, p)) }

test('4302: med kostlinjen står kostdagene kun én gang på forsiden', () => {
  const html = render(ugen)
  assert.match(html, /Kost: 5 af 7 dage logget, snit 2\.350 kcal/)
  assert.doesNotMatch(html, /Kostdage logget: \d/)
  assert.doesNotMatch(html, /Kost \d\d\.\d\d\.\d{4} – \d\d\.\d\d\.\d{4}: \d+\/\d+ dage? registreret/)
})

test('4302: uden kostlinje (ingen logs) vises ingen kostlinje fra 4297', () => {
  assert.doesNotMatch(render([]), /Kost: \d/)
})

test('4302: delte linjer er uændrede uden valget', () => {
  const row = { training: { completed: null, planned: null, rpe: null }, nutrition: { logged: 5, plan: null, reached: null } }
  assert.match(tekst(weeklyReportLines(row)), /Kostdage logget: 5\/7/)
  assert.doesNotMatch(tekst(weeklyReportLines(row, undefined, { utenKostdage: true })), /Kostdage logget/)
  const team = { asOf: day, trainingFrom: addCalendarDays(day, -27), nutritionFrom: addCalendarDays(day, -6),
    athletes: [{ athleteId, signalCount: 0, trainingDays: 2, nutritionDays: 5 }] }
  assert.match(tekst(teamAthleteLines(team, athleteId)), /5\/7 dage registreret/)
  const uden = tekst(teamAthleteLines(team, athleteId, undefined, { utenKost: true }))
  assert.doesNotMatch(uden, /^.*Kost \d/)
  assert.match(uden, /Træningslog/)
})
