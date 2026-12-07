// Ordre 3085: coachen får ikke to modsatte beskeder om check-in. Syntetiske data.
// (a) Atletsiden siger "Ingen dagsform logget i dag", ikke "Ingen check-in", over ugens "Check-in sendt".
// (b) Forsidens Kræver dig i dag tæller et sendt, ubesvaret check-in med.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup as render } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { productionFixture, athleteId } from './coachProductionFixture.mjs'
import { CoachView } from './CoachScreen.mjs'

const signal = { [athleteId]: { week_start: '2026-11-30', sent_at: '2026-12-04T10:00:00Z' } }
const idagDel = html => html.match(/data-coach-idag="true".*?(?=<\/section>)/s)?.[0] ?? ''

test('(b) forsiden: sendt, ubesvaret check-in står i Kræver dig i dag, og "Ingen kræver dig" står ikke', () => {
  const p = productionFixture()
  const uden = idagDel(render(h(CoachView, p)))
  assert.match(uden, /Ingen kræver dig i dag/)
  const kald = []
  const med = idagDel(render(h(CoachView, { ...p, checkinSignaler: signal, openProfile: (...a) => kald.push(a) })))
  assert.match(med, /Check-in uge 49/)
  assert.doesNotMatch(med, /Ingen kræver dig i dag/)
  assert.match(med, /data-coach-action="idag-checkin-synthetic-a"/)
})

test('(b) én række pr. atlet i Kræver dig i dag', () => {
  const p = productionFixture()
  const antal = html => (html.match(/data-coach-action=/g) ?? []).length
  const med = idagDel(render(h(CoachView, { ...p, checkinSignaler: signal })))
  assert.equal(antal(med), 1)
})

test('(a) atletsidens tomme linje handler om dagsform, ikke ugens check-in', () => {
  const kilde = readFileSync(new URL('../../dashboard/OversigtTab.jsx', import.meta.url), 'utf8')
  assert.match(kilde, /Ingen dagsform logget i dag endnu/)
  assert.doesNotMatch(kilde, /Ingen check-in logget i dag/)
})
