import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { CoachView } from './CoachScreen.mjs'
import { productionFixture, day, athleteId } from './coachProductionFixture.mjs'
import { addCalendarDays } from '../../calendarDate.js'
import { topSetLinje, topSetUger } from '../enkel/enkelTopFremgang.mjs'

// Ordre 4306: coachens atletkort viser top set fremgangen fra 4300 (samme beregning, samme sætlog), én linje pr. løft
// under kostlinjen fra 4297. Kun opdigtede atleter. Rød før (linjerne fandtes ikke), grøn efter.
const cards = html => [...html.matchAll(/<section aria-label="Dine atleter"[\s\S]*?<\/section>/g)].map(match => match[0])
const render = props => cards(renderToStaticMarkup(h(CoachView, props)))[0]
let n = 0
const saet = (navn, ugerSiden, weight, reps, ekstra = {}) => ({ id: `saet-${++n}`, athlete_id: athleteId, set_number: 1,
  logged_at: `${addCalendarDays(day, -7 * ugerSiden)}T10:00:00Z`, weight, reps_completed: reps, rpe_actual: 8, note: null,
  exercises: { name: navn, sessions: { id: `pas-${ugerSiden}` } }, ...ekstra })
const UGER = [
  saet('Squat top set', 2, 145, 3), saet('Squat top set', 1, 147.5, 3, { note: 'Pas lavet' }), saet('Squat top set', 0, 150, 3),
  saet('Bænkpres top set', 1, 100, 2), saet('Bænkpres top set', 0, 100, 3),
  saet('Dødløft top set', 1, 177.5, 2), saet('Dødløft top set', 0, 180, 2),
  saet('Roning', 0, 60, 10),
]
function medSaet(rows) {
  const p = productionFixture()
  p.coachActionsStatus = { ...p.coachActionsStatus, activity: { ...p.coachActionsStatus.activity, rows } }
  return p
}
const tekst = html => html.replace(/<[^>]+>/g, '\n').replace(/&#x27;/g, "'")

test('4306: atletkortet viser én linje pr. løft med top set og ændringen', () => {
  const card = render(medSaet(UGER))
  assert.match(card, /Squat: Sidst 150 kg × 3 · \+2,5 kg fra sidste uge/)
  assert.match(card, /Bænkpres: Sidst 100 kg × 3 · \+1 rep fra sidste uge/)
  assert.match(card, /Dødløft: Sidst 180 kg × 2 · \+2,5 kg fra sidste uge/)
  assert.equal([...card.matchAll(/data-coach-fremgang="/g)].length, 3)
  assert.doesNotMatch(card, /Roning: Sidst/)
})

test('4306: samme tal som atletens linje på Hjem (topSetUger og topSetLinje)', () => {
  const historik = { 'squat top set': UGER.filter(r => r.exercises.name === 'Squat top set') }
  const atlet = topSetLinje(topSetUger({ historik, logs: [], exercises: [] }).squat)
  assert.match(render(medSaet(UGER)), new RegExp(`Squat: ${atlet.replace(/[+.]/g, '\\$&')}`))
})

test('4306: fremgangen står under kostlinjen', () => {
  const card = tekst(render(medSaet(UGER)))
  const kost = card.search(/Kost: \d af 7 dage logget/), squat = card.indexOf('Squat: Sidst')
  assert.ok(kost >= 0 && squat > kost, card)
})

test('4306: under 2 uger, ufuldstændig læsning eller anden atlet giver intet', () => {
  assert.doesNotMatch(render(medSaet(UGER.filter(r => r.logged_at.startsWith(day)))), /data-coach-fremgang/)
  const p = medSaet(UGER); p.coachActionsStatus.activity.state = 'partial'
  assert.doesNotMatch(render(p), /data-coach-fremgang/)
  assert.doesNotMatch(render(medSaet(UGER.map(r => ({ ...r, athlete_id: 'en-anden' })))), /data-coach-fremgang/)
})

test('4306: intet nyt opslag, forsidens aktivitetslæsning har kg, reps og navn', () => {
  const kilde = readFileSync(new URL('../../dashboard/laesninger.js', import.meta.url), 'utf8')
  assert.match(kilde, /\.select\('id, athlete_id, logged_at, set_number, weight, reps_completed, rpe_actual, note, exercises\(name, sessions\(id\)\)'\)/)
  const model = readFileSync(new URL('./fremgang4306.mjs', import.meta.url), 'utf8')
  assert.doesNotMatch(model, /\.from\(/)
})
