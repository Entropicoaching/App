import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import Home from './AthleteHome.mjs'
import { noteSharedVideos } from './ulaestBesked.mjs'

// Ordre 2908: Hjem har én vej til coachens svar. Øverst (ulæst-linjen eller videosvaret) eller nederst, aldrig begge.
const athlete = { id: 'synthetic-h2908' }, now = new Date('2026-12-01T12:00:00Z')
const week = { id: 'synthetic-w', athlete_id: athlete.id, start_date: '2026-11-30', week_number: 1,
  sessions: [{ id: 'synthetic-s', title: 'Syntetisk pas', weekday: null, exercises: [{ id: 'synthetic-e', name: '', sets: 2 }] }] }
const msg = (id, read_at) => ({ id, sender_role: 'coach', content: 'Hej', read_at, created_at: '2026-12-01T09:00:00Z' })
const render = extra => renderToStaticMarkup(h(Home, { enabled: true, athlete, now, allWeeks: [week],
  currentWeek: week, exerciseLogs: [], storage: null, setTab: () => {}, messages: [], ...extra }))

test('ulæst besked: linjen øverst, ingen nederste Se besked og video', () => {
  noteSharedVideos(athlete.id, [])
  const html = render({ messages: [msg('m1', null)] })
  assert.match(html, /data-ny-besked/)
  assert.doesNotMatch(html, /Se besked og video/)
})

test('ulæst videosvar: kortet øverst, ingen nederste Se besked og video', () => {
  noteSharedVideos(athlete.id, [{ id: 'v1', athlete_id: athlete.id, status: 'shared', athlete_seen_at: null,
    shared_at: '2026-12-01T10:00:00Z', athlete_feedback: { focus: [{ text: 'Hold brystet oppe' }] } }])
  const html = render({ messages: [msg('m1', '2026-12-01T09:30:00Z')] })
  assert.match(html, /data-video-svar/)
  assert.doesNotMatch(html, /Se besked og video/)
  noteSharedVideos(athlete.id, [])
})

test('intet ulæst øverst: den nederste Se besked og video er der', () => {
  noteSharedVideos(athlete.id, [])
  const html = render({ messages: [msg('m1', '2026-12-01T09:30:00Z')] })
  assert.doesNotMatch(html, /data-ny-besked|data-video-svar/)
  assert.match(html, /Se besked og video/)
})
