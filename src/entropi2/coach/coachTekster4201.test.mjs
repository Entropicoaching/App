// Ordre 4201: Siden sidst og Indbakken siger kort, hvad coachen kan gøre. Ingen metatekst om appens mekanik,
// ingen tankestreger, ingen gentaget "1 af 1", og tastaturfokus er synligt på søgefeltet. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup as render } from 'react-dom/server'
import { CoachView } from './CoachScreen.mjs'
import { productionFixture, day } from './coachProductionFixture.mjs'
import { sidstForklaring, AFKORTET_TEKST } from './sidenSidst.mjs'

const META = /Første gang|herfra|huskes|browser|enheder|pr\. type|Hver atlet står i én række|Navigationen/i
const tekst = html => html.replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, '\n')

function fixture(count) {
  const p = productionFixture(), ids = Array.from({ length: count }, (_, i) => `synthetic-${i}`)
  p.athletes = ids.map((id, i) => ({ id, name: `Syntetisk ${i}` }))
  p.readContext.athleteIds = ids
  p.calendarWeeks = Object.fromEntries(ids.map(id => [id, []]))
  p.coachActionsStatus.activity = { state: 'ready', day, ids, rows: [] }
  p.coachMorningData.messages = { state: 'ready', day, ids, rows: [] }
  p.coachMorningData.videos = { state: 'ready', day, ids, rows: [] }
  p.latestByTrack = Object.fromEntries(ids.map(id => [id, { besked: { athlete_id: id, content: 'Syntetisk', created_at: `${day}T12:00:00Z` } }]))
  p.unreadByTrack = Object.fromEntries(ids.map(id => [id, { besked: 1 }]))
  delete p.coachNutrition
  return p
}

test('4201 Siden sidst: forklaringerne er korte, uden metatekst og tankestreger', () => {
  for (const t of [sidstForklaring('foerste'), sidstForklaring('genaabnet'), sidstForklaring('genaabnet', true), AFKORTET_TEKST]) {
    assert.doesNotMatch(t, META, t)
    assert.doesNotMatch(t, /[–—]/, t)
    assert.ok(t.length <= 70, `for lang (${t.length}): ${t}`)
  }
  assert.match(sidstForklaring('genaabnet'), /Tryk på en atlet/)
  assert.equal(sidstForklaring('genaabnet', true), sidstForklaring('genaabnet', false))
  assert.equal(sidstForklaring('siden'), null)
})

test('4201 Indbakken: ingen "1 af 1" under "1 opgave i alt"; tællingen står, når der er flere end vist', () => {
  const en = tekst(render(h(CoachView, { ...fixture(1), enabled: true, tab: 'inbox', today: day })))
  assert.match(en, /1 opgave i alt/)
  assert.doesNotMatch(en, /(?:^|\n)1 af 1(?:\n|$)/)
  assert.doesNotMatch(en, META)
  assert.doesNotMatch(en, /[–—]/)
  const mange = tekst(render(h(CoachView, { ...fixture(25), enabled: true, tab: 'inbox', today: day, inboxLimit: 10, onShowMoreInbox() {} })))
  assert.match(mange, /(?:^|\n)10 af 25(?:\n|$)/)
  assert.match(mange, /Vis 10 flere/)
})

test('4201 Indbakken uden navigation: siger, hvad coachen kan gøre', () => {
  const p = fixture(1)
  delete p.openProfile
  const html = tekst(render(h(CoachView, { ...p, enabled: true, tab: 'inbox', today: day })))
  assert.doesNotMatch(html, /Navigationen er ikke tilsluttet/)
  assert.match(html, /Genindlæs siden/)
})

test('4201 tastaturfokus: søgefeltet har samme synlige fokusring som knapper og folde', () => {
  const html = render(h(CoachView, { ...fixture(1), enabled: true, today: day }))
  assert.match(html, /:is\(button,summary,input\):focus-visible\{outline:3px solid #f1cf7b/)
})
