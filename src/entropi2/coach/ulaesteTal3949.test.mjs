// Ordre 3949 (Marc 12. dec., rapport E punkt E4): tællerne passer sammen før og efter Send. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup as render } from 'react-dom/server'
import { productionFixture, day, athleteId } from './coachProductionFixture.mjs'
import { CoachView } from './CoachScreen.mjs'
import { ulaesteTalTraad, ulaesteTalPrAtlet } from './ulaesteTal.mjs'

const besked = (id, from, at, extra = {}) => ({ id, athlete_id: athleteId, sender_role: from, content: 'x', created_at: `${day}T${at}:00Z`, read_by_coach: false, ...extra })
const video = (id, at) => ({ id, athlete_id: athleteId, status: 'draft', source_mode: 'athlete_submission', created_at: `${day}T${at}:00Z` })
const forside = (messages, videos = []) => {
  const p = productionFixture()
  p.coachMorningData.messages.rows = messages; p.coachMorningData.videos.rows = videos
  const unread = messages.filter(m => m.sender_role === 'athlete' && !m.read_by_coach)
  p.unreadByTrack = { [athleteId]: { besked: unread.length } }
  p.latestByTrack = { [athleteId]: { besked: unread[0] } }
  return render(h(CoachView, { ...p, tab: 'inbox', onFjern: () => {}, today: day }))
}
const traad = (from, unread, kind = 'message') => ({ kind, unreadCoach: unread, value: { sender_role: from } })

test('tråden: ubesvarede før Send tæller besked og video, efter Send er de 0', () => {
  const foer = [traad('athlete', true), traad('athlete', true), traad('athlete', true, 'video')]
  assert.deepEqual([ulaesteTalTraad(foer).beskeder, ulaesteTalTraad(foer).videoer, ulaesteTalTraad(foer).ialt], [2, 1, 3])
  const efter = [...foer, traad('coach', false)]
  assert.equal(ulaesteTalTraad(efter).ialt, 0)
  assert.equal(ulaesteTalTraad([...efter, traad('athlete', true)]).ialt, 1)
})

test('forsiden: samme tal som tråden, pr. atlet og i alt', () => {
  const rows = [besked('m1', 'athlete', '08:00'), besked('m2', 'athlete', '08:05')]
  const tal = ulaesteTalPrAtlet({ messages: rows, videos: [video('v1', '08:10')] })
  assert.equal(tal.perAtlet.get(athleteId).beskeder, 2)
  assert.equal(tal.perAtlet.get(athleteId).videoer, 1)
  assert.equal(tal.ialt, 3)
  const efterSvar = ulaesteTalPrAtlet({ messages: [...rows, besked('c1', 'coach', '09:00')], videos: [video('v1', '08:10')] })
  assert.equal(efterSvar.ialt, 0)
})

test('forsiden: rækken viser 2 ulæste før Send og er væk efter Send', () => {
  const foer = [besked('m1', 'athlete', '08:00'), besked('m2', 'athlete', '08:05')]
  assert.match(forside(foer), /2 ulæste beskeder/)
  const efter = forside([...foer, besked('c1', 'coach', '09:00', { read_by_coach: true })])
  assert.doesNotMatch(efter, /ulæste beskeder|ulæst besked/)
})

test('forsiden: kun den ene besked tæller, når coachen har svaret midt imellem', () => {
  const html = forside([besked('m1', 'athlete', '08:00'), besked('c1', 'coach', '09:00'), besked('m2', 'athlete', '10:00')])
  assert.match(html, /1 ulæst besked/)
})
