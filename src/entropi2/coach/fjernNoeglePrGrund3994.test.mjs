// Ordre 3994 (Marc 12. dec.: "først skal coachen kunne fjerne notifikationer"): Fjern alle i Kræver dig i dag
// husker hver grund for atleten, så rækken ikke kommer igen efter genindlæsning. Syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup as render } from 'react-dom/server'
import { productionFixture, day, athleteId } from './coachProductionFixture.mjs'
import { CoachView } from './CoachScreen.mjs'
import { coachHomeModel } from './coachModel.mjs'
import { summarizeCoachMessages } from '../../coachInboxState.js'
import { medFjernet, udenFjernede, indlaesFjernet, gemFjernet } from './coachFjern.mjs'

const besked = (id, created) => ({ id, athlete_id: athleteId, sender_role: 'athlete', read_by_coach: false, category: 'besked', content: 'Syntetisk', created_at: created })
const video = (id, created) => ({ id, athlete_id: athleteId, status: 'draft', source_mode: 'athlete_submission', created_at: created })
const props = (beskeder, videoer) => {
  const p = productionFixture()
  p.coachMorningData.messages.rows = beskeder
  Object.assign(p, summarizeCoachMessages(beskeder))
  p.coachMorningData.videos.rows = videoer
  return { ...p, tab: 'home', onFjern: () => {} }
}
const nu = new Date(`${day}T12:00:00Z`)
const hukommelse = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) } }

test('atlet med besked og video: Fjern alle husker begge grunde efter genindlæsning', () => {
  const p = props([besked('m1', `${day}T08:00:00Z`)], [video('v1', `${day}T09:00:00Z`)])
  const idag = coachHomeModel(p, nu).idag
  assert.equal(idag.length, 1)
  assert.ok(idag[0].grunde.length >= 2, 'rækken bærer både besked og video som grunde')
  const lager = hukommelse()
  gemFjernet('coach-a', medFjernet(indlaesFjernet('coach-a', lager), idag), lager)
  const fjernet = indlaesFjernet('coach-a', lager)
  assert.equal(udenFjernede(coachHomeModel(p, nu).idag, fjernet).length, 0)
  assert.doesNotMatch(render(h(CoachView, { ...p, fjernet })), /data-coach-idag-row|data-coach-action="(video|message)-/)
})

test('ny besked efter Fjern alle: rækken kommer igen', () => {
  const p = props([besked('m1', `${day}T08:00:00Z`)], [video('v1', `${day}T09:00:00Z`)])
  const fjernet = medFjernet({}, coachHomeModel(p, nu).idag)
  const ny = props([besked('m1', `${day}T08:00:00Z`), besked('m2', `${day}T10:00:00Z`)], [video('v1', `${day}T09:00:00Z`)])
  assert.equal(udenFjernede(coachHomeModel(ny, nu).idag, fjernet).length, 1)
  const nyVideo = props([besked('m1', `${day}T08:00:00Z`)], [video('v1', `${day}T09:00:00Z`), video('v2', `${day}T11:00:00Z`)])
  assert.equal(udenFjernede(coachHomeModel(nyVideo, nu).idag, fjernet).length, 1)
})

test('gamle gemte nøgler læses uden fejl', () => {
  const p = props([besked('m1', `${day}T08:00:00Z`)], [video('v1', `${day}T09:00:00Z`)])
  const rows = coachHomeModel(p, nu).idag
  const gammel = { [rows[0].key]: '1|2|gammel' }
  assert.equal(udenFjernede(rows, gammel).length, 1)
  assert.equal(udenFjernede(rows, null).length, 1)
})
