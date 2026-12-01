import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import Home from './AthleteHome.mjs'
import { noteSharedVideos, homeVideoAnswer, videoFeedbackText } from './ulaestBesked.mjs'

// Ordre 2767: Hjem viser coachens fokus fra det ulæste videosvar; nyere ulæst besked går forud.
const athlete = { id: 'synthetic-v2767' }, now = new Date('2026-12-01T12:00:00Z')
const week = { id: 'synthetic-w', athlete_id: athlete.id, start_date: '2026-11-30', week_number: 1,
  sessions: [{ id: 'synthetic-s', title: 'Syntetisk pas', weekday: null, exercises: [{ id: 'synthetic-e', name: '', sets: 2 }] }] }
const fb = { works: [{ text: 'Stangen holder sig tæt' }], focus: [{ text: 'Hold brystet oppe i bunden' }], next_set: [{ text: 'Pause et sekund' }] }
const video = (id, extra) => ({ id, athlete_id: athlete.id, status: 'shared', athlete_seen_at: null,
  shared_at: '2026-12-01T10:00:00Z', athlete_feedback: fb, ...extra })
const msg = (id, created_at) => ({ id, sender_role: 'coach', content: 'Hej', read_at: null, created_at })
const render = extra => renderToStaticMarkup(h(Home, { enabled: true, athlete, now, allWeeks: [week],
  currentWeek: week, exerciseLogs: [], storage: null, setTab: () => {}, messages: [], ...extra }))

test('teksten vælges: fokus, ellers næste sæt, ellers det der virker, ellers tom', () => {
  assert.equal(videoFeedbackText(video('a')), 'Hold brystet oppe i bunden')
  assert.equal(videoFeedbackText(video('a', { athlete_feedback: { next_set: [{ text: ' Pause ' }], works: fb.works } })), 'Pause')
  assert.equal(videoFeedbackText(video('a', { athlete_feedback: { works: fb.works } })), 'Stangen holder sig tæt')
  assert.equal(videoFeedbackText(video('a', { athlete_feedback: { focus: [], works: [{ text: ' ' }] } })), '')
  assert.equal(videoFeedbackText(video('a', { athlete_feedback: null })), '')
})

test('videosvar nyere end besked vinder; besked nyere går forud; tom feedback viser intet', () => {
  noteSharedVideos(athlete.id, [video('v1')])
  assert.equal(homeVideoAnswer([msg('m1', '2026-12-01T09:00:00Z')], athlete.id)?.text, 'Hold brystet oppe i bunden')
  assert.equal(homeVideoAnswer([msg('m2', '2026-12-01T11:00:00Z')], athlete.id), null)
  noteSharedVideos(athlete.id, [video('v1', { athlete_feedback: {} })])
  assert.equal(homeVideoAnswer([], athlete.id), null)
  noteSharedVideos(athlete.id, [video('v1', { athlete_seen_at: '2026-12-01T10:30:00Z' })])
  assert.equal(homeVideoAnswer([], athlete.id), null)
})

test('Hjem viser fokus og én knap Se svaret, uden toast', () => {
  noteSharedVideos(athlete.id, [video('v1')])
  const html = render()
  assert.match(html, /data-video-svar/)
  assert.match(html, /Hold brystet oppe i bunden/)
  assert.match(html, />Se svaret</)
  assert.doesNotMatch(html, /Se besked og video/)
  noteSharedVideos(athlete.id, [video('v1')])
  assert.doesNotMatch(render({ sessionReadOnly: true }), /data-video-svar/)
})
