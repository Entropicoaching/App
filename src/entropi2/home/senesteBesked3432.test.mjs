import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import HomeSession from './HomeSession.mjs'
import * as ulaest from './ulaestBesked.mjs'
import { unreadSummary, shareUnread } from '../conversation/unreadHost.mjs'
import { threadFor } from '../conversation/conversationModel.mjs'

// Ordre 3432: en ny coachbesked, samtalen henter live efter første indlæsning, når også Hjems tekst,
// selv om værtens messages (AthleteView, låst) ikke opdateres. Kun syntetiske data.
const athlete = { id: 'synthetic-3432' }, now = new Date('2026-12-08T12:00:00Z')
const week = { id: 'synthetic-w3432', athlete_id: athlete.id, start_date: '2026-12-07', week_number: 1,
  sessions: [{ id: 'synthetic-s3432', title: 'Syntetisk pas', weekday: null, exercises: [{ id: 'synthetic-e3432', name: '', sets: 2 }] }] }
const msg = (id, content, created_at, extra) => ({ id, athlete_id: athlete.id, sender_role: 'coach', content, created_at, read_at: '2026-12-08T09:00:00Z', ...extra })
const gammel = msg('synthetic-m1', 'Gammel syntetisk besked', '2026-12-08T08:00:00Z')
const ny = msg('synthetic-m2', 'Ny syntetisk besked', '2026-12-08T11:00:00Z')
const render = messages => renderToStaticMarkup(h(HomeSession, { enabled: true, athlete, now, allWeeks: [week],
  currentWeek: week, exerciseLogs: [], storage: null, setTab: () => {}, messages }))
const liveRefresh = rows => {
  const snapshot = { available: true, loaded: true, role: 'athlete', athleteId: athlete.id, thread: threadFor(athlete.id, rows) }
  shareUnread({ athlete, setUnreadMsgCount: () => {} }, unreadSummary(snapshot), null)
}

test('ny coachbesked efter første indlæsning giver ny tekst på Hjem', () => {
  const host = [gammel]
  const foer = render(host)
  assert.match(foer, /Gammel syntetisk besked/)
  liveRefresh([gammel, ny])
  const efter = render(host)
  assert.match(efter, /Ny syntetisk besked/)
  assert.doesNotMatch(efter, /Gammel syntetisk besked/)
})

test('flettede beskeder: ny ulæst tæller, læst fra samtalen vinder, anden atlet røres ikke', () => {
  const ulaestRow = msg('synthetic-m3', 'Ulæst syntetisk', '2026-12-08T11:30:00Z', { read_at: null })
  liveRefresh([gammel, ny, ulaestRow])
  const flettet = ulaest.withConversationMessages([gammel], athlete.id)
  assert.deepEqual(flettet.map(m => m.id), ['synthetic-m1', 'synthetic-m2', 'synthetic-m3'])
  assert.equal(ulaest.unreadCoachCount(flettet, athlete.id), 1)
  const vaertUlaest = { ...ny, read_at: null }
  assert.equal(ulaest.withConversationMessages([gammel, vaertUlaest], athlete.id).find(m => m.id === ny.id).read_at, ny.read_at)
  const andre = [msg('synthetic-x', 'Anden', '2026-12-08T08:00:00Z', { athlete_id: 'synthetic-anden' })]
  assert.equal(ulaest.withConversationMessages(andre, 'synthetic-anden'), andre)
})
