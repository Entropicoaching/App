// Ordre 2533: Indbakkens række viser hvor længe noget har ventet. Syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup as render } from 'react-dom/server'
import { productionFixture, day, athleteId } from './coachProductionFixture.mjs'
import { CoachView, ventetidTekst } from './CoachScreen.mjs'

const view = created => {
  const p = productionFixture()
  p.coachMorningData.videos.rows = [{ id: 'v1', athlete_id: athleteId, status: 'draft', source_mode: 'athlete_submission', ...(created ? { created_at: created } : {}) }]
  return render(h(CoachView, { ...p, tab: 'inbox' }))
}

test('ventetidTekst: i dag, i går, 3 dage, manglende dato', () => {
  assert.equal(ventetidTekst(`${day}T08:00:00Z`, day), ' · i dag')
  assert.equal(ventetidTekst('2026-11-02T08:00:00Z', day), ' · i går')
  assert.equal(ventetidTekst('2026-10-31T08:00:00Z', day), ' · 3 dage')
  assert.equal(ventetidTekst(undefined, day), '')
  assert.equal(ventetidTekst('ikke en dato', day), '')
})

test('Indbakkens række viser alderen bag grunden', () => {
  assert.match(view(`${day}T08:00:00Z`), /Video venter på feedback · i dag/)
  assert.match(view('2026-11-02T08:00:00Z'), /Video venter på feedback · i går/)
  assert.match(view('2026-10-31T08:00:00Z'), /Video venter på feedback · 3 dage/)
  const none = view(null)
  assert.match(none, /Video venter på feedback/)
  assert.doesNotMatch(none, /Video venter på feedback · /)
})
