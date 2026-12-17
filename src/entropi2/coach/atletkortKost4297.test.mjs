import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { CoachView } from './CoachScreen.mjs'
import { productionFixture, day, athleteId } from './coachProductionFixture.mjs'
import { addCalendarDays } from '../../calendarDate.js'
import { dayReceipt } from '../../mealEvidence.mjs'

// Ordre 4297: coachens atletkort viser ugens kost fra rigtige logs (meal_logs), lige under vægtlinjen fra 4291.
// Kun opdigtede atleter. Rød før (linjen fandtes ikke), grøn efter.
const cards = html => [...html.matchAll(/<section aria-label="Dine atleter"[\s\S]*?<\/section>/g)].map(match => match[0])
const render = props => cards(renderToStaticMarkup(h(CoachView, props)))[0]
const meal = (offset, kcal, n = 0) => ({ id: `kost-${offset}-${n}`, athlete_id: athleteId,
  date: addCalendarDays(day, -offset), meal: 'Syntetisk måltid', kcal, protein: 40 })

// Fem loggede dage (én dag med to måltider og en kvittering): snit 11.750 / 5 = 2.350 kcal pr. logget dag,
// samme grundlag og tal som Kost & mål.
function medKost(rows) {
  const p = productionFixture()
  p.coachNutrition = { ...p.coachNutrition, rows }
  return p
}
const ugen = [meal(6, 2000), meal(5, 1500), meal(5, 1000, 1), meal(3, 2400), meal(1, 2500), meal(0, 2350)]
const kvittering = { id: 'kvit-5', athlete_id: athleteId, ...dayReceipt(ugen.filter(r => r.date === addCalendarDays(day, -5)), addCalendarDays(day, -5), day) }

test('4297: atletkortet viser ugens kost fra rigtige logs', () => {
  const card = render(medKost([...ugen, kvittering]))
  assert.match(card, /Kost: 5 af 7 dage logget, snit 2\.350 kcal/)
  assert.match(card, /data-coach-kost-uge="synthetic-a"/)
})

test('4297: kostlinjen står lige under vægtlinjen', () => {
  const p = medKost(ugen)
  p.coachAnalysis = { coachId: p.readContext.coachId, day, athleteIds: [athleteId], state: 'ready',
    byAthlete: { [athleteId]: { athleteId, day, state: 'ready', complete: true,
      cardWeight: { athleteId, day, state: 'ready', complete: true, from: addCalendarDays(day, -13), through: day,
        points: [0, 1, 2, 7, 8, 9].map(offset => ({ day: addCalendarDays(day, -offset), kg: offset < 7 ? 81 : 80 })) } } } }
  const card = render(p)
  const vaegt = card.indexOf('Vægttrend: 1 kg højere end ugen før'), kost = card.indexOf('Kost: 5 af 7 dage logget')
  assert.ok(vaegt > 0 && kost > vaegt, card)
  const mellem = card.slice(vaegt, kost)
  assert.doesNotMatch(mellem, /data-coach-short-signal/, 'intet andet signal mellem vægt og kost')
})

test('4297: én logget dag giver dage uden snit; uden logs eller uden læsning vises intet', () => {
  // 4376: under 3 loggede dage står "for få dage" efter dagene i stedet for tal.
  assert.match(render(medKost([meal(0, 900)])), /Kost: 1 af 7 dage logget, for få dage</)
  assert.doesNotMatch(render(medKost([meal(0, 900)])), /logget, snit/)
  assert.doesNotMatch(render(medKost([])), /Kost: \d/)
  assert.doesNotMatch(render(medKost([kvittering])), /Kost: \d/)
  for (const state of ['partial', 'error']) {
    const p = medKost(ugen); p.coachNutrition.state = state
    assert.doesNotMatch(render(p), /Kost: \d/)
  }
  const gammel = medKost(ugen); gammel.coachNutrition.day = addCalendarDays(day, -1)
  assert.doesNotMatch(render(gammel), /Kost: \d/)
  const ukendt = medKost([...ugen, { ...meal(3, null, 2), kcal: 'x' }])
  assert.match(render(ukendt), /Kost: 5 af 7 dage logget, snit 2\.350 kcal/, 'et måltid uden kcal springes over som i Kost & mål')
})

test('4297: samme snit som Kost & mål (nutritionWeek)', async () => {
  const { nutritionWeek } = await import('../kostMaal/nutritionWeek.mjs')
  const p = medKost(ugen)
  assert.match(nutritionWeek({ ...p, athlete: p.athletes[0], today: day }).text, /gns\. 2\.350 kcal/)
})

test('4297: ingen ny læsning; linjen bygger på forsidens ene kostlæsning (meal_logs, 7 dage)', () => {
  const src = readFileSync(new URL('./kostUge4297.mjs', import.meta.url), 'utf8')
  assert.doesNotMatch(src, /\.from\(/)
  assert.match(readFileSync(new URL('./coachWorkspaceModel.mjs', import.meta.url), 'utf8'), /kostUgeTekst\(props, athlete, day\)/)
})
