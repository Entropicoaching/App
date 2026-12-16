// Ordre 4276 (Marc 15. dec.: hver oplysning ét sted): en besked eller video, der allerede har sin egen synlige række i
// Kræver dig i dag, gentages ikke i overblikket øverst. Det, der kun ligger i Vis alle eller i en Også-linje, står stadig i overblikket.
// Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup as render } from 'react-dom/server'
import { productionFixture, day, athleteId } from './coachProductionFixture.mjs'
import { CoachView } from './CoachScreen.mjs'
import { venterKategorier } from './venterOverblik4230.mjs'

const A = { id: 'a', name: 'Syntetisk a' }, B = { id: 'b', name: 'Syntetisk b' }
const besked = athlete => ({ key: `message-${athlete.id}-besked`, athlete, item: { kind: 'message', count: 1, track: 'besked' } })
const video = athlete => ({ key: `video-v-${athlete.id}`, athlete, item: { kind: 'video' } })

test('4276: en række, der står synligt i listen, gentages ikke i overblikket', () => {
  const rows = [besked(A), besked(B), video(A)]
  const k = venterKategorier({ rows, athletes: [A, B], vist: [`message-${A.id}-besked`] })
  assert.deepEqual(k.map(x => [x.key, x.titel, x.punkter.map(p => p.athlete.id)]),
    [['beskeder', '1 ulæst besked', ['b']], ['videoer', '1 video til feedback', ['a']]])
  assert.deepEqual(venterKategorier({ rows: [besked(A)], athletes: [A], vist: [`message-${A.id}-besked`] }), [])
  // Uden vist er intet ændret.
  assert.equal(venterKategorier({ rows, athletes: [A, B] })[0].titel, '2 ulæste beskeder')
})

test('4276: forsiden viser atletens ulæste besked ét sted, i rækken', () => {
  const p = productionFixture()
  const m = { id: 'm1', athlete_id: athleteId, sender_role: 'athlete', read_by_coach: false, created_at: `${day}T07:00:00Z`, content: 'Note til Dag 1 (3 af 5): Syntetisk', track: 'besked' }
  p.coachMorningData.messages = { ...p.coachMorningData.messages, rows: [m] }
  p.unreadByTrack = { [athleteId]: { besked: 1 } }
  p.latestByTrack = { [athleteId]: { besked: m } }
  const html = render(h(CoachView, { ...p, onFjern: () => {}, today: day, openProfile: () => {}, openCoachPriorityItem: () => {} }))
  assert.match(html, /data-coach-action=/)
  // Kun synlig tekst i Kræver dig i dag tælles (aria-label og title står ikke på skærmen).
  const start = html.indexOf('data-coach-idag'), slut = html.indexOf('data-coach-athlete-workspace')
  const tekst = html.slice(start, slut > start ? slut : undefined).replace(/<[^>]*>/g, ' ')
  // Ordre 4280: pasnotens række siger hvilket pas ("Note til Dag 1"), ikke antallet; beskeden står stadig kun i rækken.
  assert.equal((tekst.match(/Note til Dag 1/g) || []).length, 1, 'pasnoten står kun i rækken')
  assert.doesNotMatch(tekst, /1 ulæst besked/)
  assert.doesNotMatch(html, /data-coach-venter="beskeder"/)
})
