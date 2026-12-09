import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { CheckinReply } from './CoachWeeklyCheckin.mjs'
import { checkinReplyContent, isCheckinReply, sendCheckinReply } from './checkinSvar.mjs'
import { unreadAreCheckinReplies, unreadCoachLabel, noteReadMessages } from '../home/ulaestBesked.mjs'
import Home from '../home/AthleteHome.mjs'

// Ordre 2985: coachen svarer på atletens check-in fra kortet på Oversigt; svaret er en coachbesked i messages,
// og atletens Hjem siger med ord, at coachen har svaret på check-in'et.
const row = { athlete_id: 'synthetic-a', week_start: '2026-11-30', sleep_hours: 7, energy: 4, stress: 2, pain: 1, comment: null }

function fakeClient(error = null) {
  const inserts = []
  return { inserts, from: table => ({ insert: async values => { inserts.push({ table, values }); return { error } } }) }
}

test('svaret får ugenummeret foran og afvises tomt, for langt eller uden uge', () => {
  assert.equal(checkinReplyContent(row, '  Flot uge, hold søvnen  '), 'Svar på dit check-in uge 49: Flot uge, hold søvnen')
  for (const text of ['', '   ', null, 'x'.repeat(2001)]) assert.equal(checkinReplyContent(row, text), null)
  assert.equal(checkinReplyContent({ week_start: null }, 'Hej'), null)
})

test('send skriver én coachbesked i messages til atletens samtale', async () => {
  const client = fakeClient()
  const content = await sendCheckinReply({ client, athleteId: 'synthetic-a', row, text: 'Godt arbejde' })
  // Ordre 3593: rækken får klientens id, så et genforsøg ikke giver en dublet.
  const [{ values: { id, ...values } }] = client.inserts
  assert.match(id, /^[0-9a-f-]{36}$/)
  assert.deepEqual(client.inserts, [{ table: 'messages', values: { id, ...values } }])
  assert.deepEqual(values, { athlete_id: 'synthetic-a', sender_role: 'coach', content, category: 'besked' })
  await assert.rejects(sendCheckinReply({ client: fakeClient({ message: 'nej' }), athleteId: 'synthetic-a', row, text: 'Hej' }))
  await assert.rejects(sendCheckinReply({ client, athleteId: 'synthetic-a', row, text: ' ' }))
  assert.equal(client.inserts.length, 1)
})

test('kortet viser svarfelt og Send svar uden ekstra tryk', () => {
  const html = renderToStaticMarkup(h(CheckinReply, { athleteId: 'synthetic-a', row, client: fakeClient(), send: async () => {} }))
  assert.match(html, /data-checkin-svar/)
  assert.match(html, /<textarea[^>]*aria-label="Feedback på check-in"/)
  assert.match(html, /<button type="submit" disabled=""[^>]*>Send svar<\/button>/)
  const source = readFileSync(new URL('./CoachWeeklyCheckin.mjs', import.meta.url), 'utf8')
  assert.match(source, /h\(CheckinReply, \{ key: `\$\{athleteId\}:\$\{row\.week_start\}`/)
})

test('Hjem siger, at coachen har svaret på check-in, kun når den ulæste besked er et check-in-svar', () => {
  const svar = { id: 'r1', sender_role: 'coach', content: checkinReplyContent(row, 'Flot'), read_at: null }
  const anden = { id: 'r2', sender_role: 'coach', content: 'Hej', read_at: null }
  assert.equal(isCheckinReply(svar), true)
  assert.equal(isCheckinReply({ ...svar, sender_role: 'athlete' }), false)
  assert.equal(unreadAreCheckinReplies([svar], 'synthetic-h1'), true)
  assert.equal(unreadAreCheckinReplies([svar, anden], 'synthetic-h1'), false)
  assert.equal(unreadAreCheckinReplies([{ ...svar, read_at: 'x' }], 'synthetic-h1'), false)
  assert.equal(unreadCoachLabel(1, 0, { checkinSvar: true }), 'Coachen har svaret på dit check-in')
  assert.equal(unreadCoachLabel(1, 0), 'Ny besked fra din coach')
  assert.equal(unreadCoachLabel(1, 1, { checkinSvar: true }), '2 nye svar fra din coach')

  const athlete = { id: 'synthetic-h2' }
  const week = { id: 'synthetic-w', athlete_id: athlete.id, start_date: '2026-11-30', week_number: 1,
    sessions: [{ id: 'synthetic-s', title: 'Syntetisk pas', weekday: null, exercises: [{ id: 'synthetic-e', name: '', sets: 2 }] }] }
  const render = messages => renderToStaticMarkup(h(Home, { enabled: true, athlete, now: new Date('2026-12-06T12:00:00Z'),
    allWeeks: [week], currentWeek: week, exerciseLogs: [], storage: null, setTab: () => {}, messages }))
  assert.match(render([svar]), /data-ny-besked[^>]*>Coachen har svaret på dit check-in<\/button>/)
  assert.match(render([anden]), /data-ny-besked[^>]*>Ny besked fra din coach<\/button>/)
  noteReadMessages(athlete.id, ['r1'])
  assert.doesNotMatch(render([svar]), /data-ny-besked/)
})
