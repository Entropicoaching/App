// Ordre 4026: Mig-siden siger sandt, hvor Log ud ligger, og at maal gemmes paa telefonen.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ProfilePage } from './ProfilePage.mjs'
import { ProfileGoalsView } from './ProfileGoalsView.mjs'
import { athleteGoals, goalDraft } from './profileGoalsModel.mjs'

const athlete = { id: 'fixture-athlete', user_id: 'fixture-user', goal: 'bulk', weight_class: 83, competition_date: '2027-03-14' }

test('Mig-siden peger paa Mere-menuen for Log ud, ikke paa kontomenuen', () => {
  const html = renderToStaticMarkup(h(ProfilePage, { enabled: true, ownerId: athlete.user_id, athlete, onClose() {},
    client: { from() { assert.fail('SSR database access') } } }))
  assert.match(html, /Log ud ligger under Mere nederst på skærmen\./)
  assert.doesNotMatch(html, /kontomenuen/)
})

test('maalteksten siger, at maal gemmes paa telefonen og at coachen faar dem via Beskeder', () => {
  const values = athleteGoals(athlete)
  const state = { phase: 'ready', values, draft: goalDraft(values), localFields: [], errors: {}, message: '', pending: false }
  const html = renderToStaticMarkup(h(ProfileGoalsView, { state }))
  assert.match(html, /Dine mål gemmes på denne telefon\. Vil du have din coach med, så skriv dem i Beskeder\./)
  assert.doesNotMatch(html, /Din coach ser ikke dine ændringer endnu/)
})
