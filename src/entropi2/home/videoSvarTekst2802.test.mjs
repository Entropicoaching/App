import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import Home from './AthleteHome.mjs'
import { noteSharedVideos, homeVideoAnswer, videoFeedbackText } from './ulaestBesked.mjs'

// Ordre 2802: coachens korte video og talesvar giver en tekst på Hjem, også uden skrevet fokus.
const athlete = { id: 'synthetic-v2802' }, now = new Date('2026-12-01T12:00:00Z')
const week = { id: 'synthetic-w', athlete_id: athlete.id, start_date: '2026-11-30', week_number: 1,
  sessions: [{ id: 'synthetic-s', title: 'Syntetisk pas', weekday: null, exercises: [{ id: 'synthetic-e', name: '', sets: 2 }] }] }
const video = (id, athlete_feedback) => ({ id, athlete_id: athlete.id, status: 'shared', athlete_seen_at: null,
  shared_at: '2026-12-01T10:00:00Z', athlete_feedback })
const render = () => renderToStaticMarkup(h(Home, { enabled: true, athlete, now, allWeeks: [week],
  currentWeek: week, exerciseLogs: [], storage: null, setTab: () => {}, messages: [] }))
const at = '2026-12-01T10:00:00Z'

test('skrift som før: fokus, næste sæt, det der virker', () => {
  assert.equal(videoFeedbackText(video('a', { focus: [{ text: 'Brystet op' }], works: [{ text: 'Tæt stang' }] })), 'Brystet op')
  assert.equal(videoFeedbackText(video('a', { works: [{ text: 'Tæt stang' }] })), 'Tæt stang')
  assert.equal(videoFeedbackText(video('a', { focus: [] })), '')
})

test('coachvideo og talesvar med fokus viser fokus', () => {
  assert.equal(videoFeedbackText(video('a', { coachvideo: { id: 'c', at, focus: ' Tryk op i hælene ' } })), 'Tryk op i hælene')
  assert.equal(videoFeedbackText(video('a', { talesvar: { id: 't', at, focus: 'Dyb vejrtrækning' } })), 'Dyb vejrtrækning')
})

test('uden fokus siger teksten, hvad coachen har sendt', () => {
  assert.equal(videoFeedbackText(video('a', { coachvideo: { id: 'c', at } })), 'Coachen har sendt dig en kort video')
  assert.equal(videoFeedbackText(video('a', { talesvar: { id: 't', at, focus: null } })), 'Coachen har talt over din video')
  assert.equal(videoFeedbackText(video('a', { coachvideo: null, talesvar: null })), '')
})

test('Hjem viser kortet Svar på din video for kort video og talesvar uden fokus', () => {
  noteSharedVideos(athlete.id, [video('v1', { coachvideo: { id: 'c', at } })])
  assert.equal(homeVideoAnswer([], athlete.id)?.text, 'Coachen har sendt dig en kort video')
  const html = render()
  assert.match(html, /data-video-svar/)
  assert.match(html, /Coachen har sendt dig en kort video/)
  noteSharedVideos(athlete.id, [video('v1', { talesvar: { id: 't', at, focus: null } })])
  assert.match(render(), /Coachen har talt over din video/)
})
