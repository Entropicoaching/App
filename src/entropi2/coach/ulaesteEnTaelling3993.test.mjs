// Ordre 3993: forside, badge og tråd tæller ulæst og ubesvaret ens. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { taelCoachBeskeder, ubesvaredeBeskeder } from './ulaesteEnTaelling.mjs'
import { summarizeCoachMessages } from '../../coachInboxState.js'
import { ulaesteTalPrAtlet } from './ulaesteTal.mjs'

const a = 'a-1'
const m = (id, from, at, read = false) => ({ id, athlete_id: a, sender_role: from, content: 'x', created_at: `2026-12-12T${at}:00Z`, read_by_coach: read })

test('før svar: begge ulæste er også ubesvarede', () => {
  const rows = [m('1', 'athlete', '08:00'), m('2', 'athlete', '08:05')]
  assert.deepEqual(taelCoachBeskeder(rows), { ubesvaret: 2, ulaeste: 2 })
})

test('efter coachens svar tælles den gamle besked hverken som ulæst eller ubesvaret', () => {
  const rows = [m('1', 'athlete', '08:00'), m('c', 'coach', '09:00', true), m('2', 'athlete', '10:00')]
  assert.deepEqual(taelCoachBeskeder(rows), { ubesvaret: 1, ulaeste: 1 })
  assert.deepEqual(ubesvaredeBeskeder(rows).map(x => x.id), ['2'])
})

test('læst men ubesvaret: ulæst 0, ubesvaret 1', () => {
  assert.deepEqual(taelCoachBeskeder([m('c', 'coach', '09:00', true), m('2', 'athlete', '10:00', true)]), { ubesvaret: 1, ulaeste: 0 })
})

test('ens tidspunkt tæller som besvaret (som forsiden), og et svar uden senere atletbesked giver 0', () => {
  assert.equal(taelCoachBeskeder([m('1', 'athlete', '09:00'), m('c', 'coach', '09:00')]).ubesvaret, 0)
  assert.deepEqual(taelCoachBeskeder([m('1', 'athlete', '08:00'), m('c', 'coach', '09:00')]), { ubesvaret: 0, ulaeste: 0 })
  assert.deepEqual(taelCoachBeskeder(null), { ubesvaret: 0, ulaeste: 0 })
})

test('badge, forside og tråd giver samme ulæst-tal for samme beskeder', () => {
  const rows = [m('1', 'athlete', '08:00'), m('c', 'coach', '09:00', true), m('2', 'athlete', '10:00'), m('3', 'athlete', '10:05', true)]
  const badge = summarizeCoachMessages(rows).unreadCounts[a]
  const forside = ulaesteTalPrAtlet({ messages: rows, videos: [] }).perAtlet.get(a).beskeder
  assert.equal(badge, 1)
  assert.equal(forside, 1)
  assert.equal(taelCoachBeskeder(rows).ulaeste, 1)
  assert.deepEqual(summarizeCoachMessages(rows).unreadByTrack[a], { teknik: 0, besked: 1 })
})

test('badgen er uændret, når coachen ikke har svaret', () => {
  const rows = [m('1', 'athlete', '08:00'), m('2', 'athlete', '08:05')]
  assert.equal(summarizeCoachMessages(rows).unreadCounts[a], 2)
})

test('badgen regner pr. atlet: et svar til én atlet fjerner ikke en anden atlets ulæste', () => {
  const b = { ...m('b1', 'athlete', '08:00'), athlete_id: 'a-2' }
  const rows = [m('1', 'athlete', '08:00'), m('c', 'coach', '09:00', true), b]
  const tal = summarizeCoachMessages(rows).unreadCounts
  assert.equal(tal[a], undefined)
  assert.equal(tal['a-2'], 1)
})
