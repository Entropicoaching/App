import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import Home from '../entropi2/home/AthleteHome.mjs'
import { noteSharedVideos } from '../entropi2/home/ulaestBesked.mjs'
import { sporOrd } from './sporMaerke.mjs'

// Ordre 3937: atleten ser samme mærke som coachen, og et rigtigt delt videosvar når Hjem.
const athlete = { id: 'synthetic-v3937' }, now = new Date('2026-12-01T12:00:00Z')
const week = { id: 'synthetic-w', athlete_id: athlete.id, start_date: '2026-11-30', week_number: 1,
  sessions: [{ id: 'synthetic-s', title: 'Syntetisk pas', weekday: null, exercises: [{ id: 'synthetic-e', name: '', sets: 2 }] }] }
const render = messages => renderToStaticMarkup(h(Home, { enabled: true, athlete, now, allWeeks: [week],
  currentWeek: week, exerciseLogs: [], storage: null, setTab: () => {}, messages }))
const coachMsg = category => ({ id: 'm-' + category, athlete_id: athlete.id, sender_role: 'coach', content: 'Syntetisk svar',
  category, read_at: '2026-12-01T11:00:00Z', created_at: '2026-12-01T10:00:00Z' })

test('sporOrd: samme to ord som coachen, ukendt og tomt er Besked', () => {
  assert.equal(sporOrd({ category: 'teknik' }), 'Teknik')
  assert.equal(sporOrd({ category: 'besked' }), 'Besked')
  assert.equal(sporOrd({}), 'Besked')
  assert.equal(sporOrd(null), 'Besked')
})

test('Hjem: coachens seneste besked bærer sit mærke', () => {
  assert.match(render([coachMsg('teknik')]), /data-spor-maerke="Teknik"/)
  const html = render([coachMsg('besked')])
  assert.match(html, /data-spor-maerke="Besked"/)
  assert.doesNotMatch(html, /data-spor-maerke="Teknik"/)
})

test('Hjem: et rigtigt delt videosvar (status shared, svar som lister) giver Svar på din video med Teknik', () => {
  noteSharedVideos(athlete.id, [{ id: 'v1', athlete_id: athlete.id, status: 'shared', athlete_seen_at: null,
    shared_at: '2026-12-01T10:00:00Z', athlete_feedback: { focus: [{ text: 'Syntetisk: hold brystet oppe' }] } }])
  const html = render([])
  // Ordre 4292: det ene ulæste videosvar står ét sted; kortets overskrift er ulæst-linjens ord.
  assert.match(html, /Coachen har svaret på din video/)
  assert.doesNotMatch(html, /data-ny-besked/)
  assert.match(html, /hold brystet oppe/)
  assert.match(html, /data-spor-maerke="Teknik"/)
  noteSharedVideos(athlete.id, [])
})

test('Beskeder-fanen bruger mærket på coachens svar', () => {
  const src = readFileSync(new URL('./BeskederTab.jsx', import.meta.url), 'utf8')
  assert.match(src, /const sporOrd = m => trackOf\(m\) === 'teknik' \? 'Teknik' : 'Besked'/)
  assert.equal((src.match(/data-spor-maerke=/g) || []).length, 2)
})
