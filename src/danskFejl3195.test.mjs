import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { danskFejl, DANSK_NETFEJL } from './danskFejl.js'

// Ordre 3195: resten af de rå fejltekster fra 3173 går gennem danskFejl med en dansk reserve.
const src = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const RAA = /\berror\??\.message\s*\|\||result\.error\.message|error\.message\)?\s*,\s*'error'|' \+ error\.message/

const steder = {
  './dashboard/indbakkeHandlinger.js': [/showFlash\(danskFejl\(error, 'Signalet kunne ikke opdateres'\), 'error'\)/, /'Kunne ikke ændre fastgørelsen: ' \+ danskFejl\(error, 'Prøv igen\.'\)/],
  './dashboard/videoReviewHandlinger.js': [
    /showFlash\(danskFejl\(error, 'Feedbacken kunne ikke gemmes'\), 'error'\)/,
    /setVideoAnalysisReviewError\(danskFejl\(error, 'Feedbacken kunne ikke gemmes'\)\)/,
    /showFlash\(danskFejl\(error, 'Videoen kunne ikke åbnes'\), 'error'\)/,
    /showFlash\(danskFejl\(error, 'Videosvaret kunne ikke åbnes'\), 'error'\)/,
    /setVideoAnalysisReviewError\(danskFejl\(error, 'Målingen kunne ikke åbnes'\)\)/],
  './dashboard/useVideoCoachBro.js': [
    /error: danskFejl\(error, 'Baseline kunne ikke hentes'\)/,
    /error: danskFejl\(error, 'Tidligere opsætning kunne ikke hentes'\)/,
    /error: danskFejl\(result\.error, 'Databasen afviste analysen'\)/],
}
for (const [fil, regler] of Object.entries(steder)) {
  test(`3195 ${fil}: fejltekster går gennem danskFejl`, () => {
    const s = src(fil)
    for (const r of regler) assert.match(s, r)
    assert.doesNotMatch(s, RAA)
    assert.match(s, /from '\.\.\/danskFejl\.js'/)
  })
}

test('3195 reserver: engelsk fejl giver dansk tekst, netfejl giver forbindelsestekst', () => {
  for (const reserve of ['Valget blev ikke gemt. Prøv igen.', 'Signalet kunne ikke opdateres', 'Feedbacken kunne ikke gemmes', 'Videoen kunne ikke åbnes', 'Baseline kunne ikke hentes', 'Databasen afviste analysen']) {
    assert.equal(danskFejl({ message: 'JWT expired' }, reserve), reserve)
    assert.equal(danskFejl(Error('new row violates row-level security policy'), reserve), reserve)
    assert.equal(danskFejl({ message: 'Failed to fetch' }, reserve), DANSK_NETFEJL)
  }
})

test('3195 CoachMobility: result.error kommer kun fra egne danske tekster og røres ikke', () => {
  const s = src('./athlete/coachMobility.mjs')
  const tekster = [...s.matchAll(/error: '([^']+)'/g)].map(m => m[1])
  assert.ok(tekster.length >= 2)
  for (const t of tekster) assert.equal(danskFejl(t, 'R'), t)
  assert.doesNotMatch(s, /error: (?:error|e)\??\.message/)
})

test('3195 MeetDayPlanner: result.error kommer fra egne danske tekster og røres ikke', () => {
  const s = src('./athlete/staevnedagPlan.mjs')
  const tekster = [...s.matchAll(/error(?:: |\s*=\s*)'([^']+)'/g)].map(m => m[1])
  assert.ok(tekster.length >= 2)
  for (const t of tekster) assert.equal(danskFejl(t, 'R'), t)
})
