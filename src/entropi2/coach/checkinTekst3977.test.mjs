// Ordre 3977: forsidens check-in-blok bruger samme tekst som Indbakken og viser navnet én gang. Syntetiske data, fast dato.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup as render } from 'react-dom/server'
import { productionFixture } from './coachProductionFixture.mjs'
import { CoachView } from './CoachScreen.mjs'

const day = '2026-12-13', UGE = '2026-12-07', id = 'syn-beta', navn = 'Beta Syntetisk'
function fixture(tab) {
  const p = productionFixture()
  return { ...p, today: day, tab, readContext: { coachId: 'synthetic-coach', day, athleteIds: [id] }, athletes: [{ id, name: navn }],
    checkinSignaler: { [id]: { week_start: UGE, sent_at: '2026-12-12T10:00:00Z', pain: 6 } } }
}
const knap = html => html.match(/<button[^>]*data-coach-checkin="syn-beta"[^>]*>(.*?)<\/button>/)?.[1] ?? ''
const tekst = html => knap(html).replace(/<[^>]+>/g, '')

test('forsiden viser smerte som indbakken og navnet kun én gang', () => {
  const forside = render(h(CoachView, fixture('home')))
  assert.match(forside, /data-coach-checkin-idag/)
  assert.match(tekst(forside), /Check-in uge 50 · smerte 6\/10/)
  const blok = forside.match(/data-coach-checkin-idag.*?<\/ul>/s)[0]
  assert.equal(blok.replace(/aria-label="[^"]*"/g, '').split(navn).length - 1, 1)
})

test('indbakken og forsiden bærer samme check-in-tekst', () => {
  const inbox = tekst(render(h(CoachView, fixture('inbox'))))
  const forside = tekst(render(h(CoachView, fixture('home'))))
  assert.ok(inbox.includes('Check-in uge 50 · smerte 6/10'))
  assert.ok(forside.includes('Check-in uge 50 · smerte 6/10'))
})

test('uden smerte står kun Check-in uge NN', () => {
  const f = fixture('home'); f.checkinSignaler[id].pain = 2
  assert.match(tekst(render(h(CoachView, f))), /Check-in uge 50$/)
})
