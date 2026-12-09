import test from 'node:test'
import assert from 'node:assert/strict'
import { weeklyConversationSummary as summary } from './weeklyConversationSummary.mjs'

// Ordre 3506: PostgREST leverer timestamptz med op til seks decimaler; ugeresuméet må ikke tabe dem.
const options = { enabled: true, athleteId: 'synthetic-athlete',
  start: '2026-12-07T00:00:00+01:00', end: '2026-12-14T00:00:00+01:00' }
const message = (id, sender_role, created_at) => ({ id, sender_role, created_at,
  athlete_id: options.athleteId, content: 'Syntetisk tekst' })

test('ordre 3506: beskeder med mikrosekunder tæller i coachens ugeresumé', () => {
  const counts = summary({ ...options, messages: [
    message('a1', 'athlete', '2026-12-09T08:00:00.123456+00:00'),
    message('a2', 'athlete', '2026-12-09T09:00:00.1234Z'),
  ] })
  assert.equal(counts.totalMessages, 2)
  assert.equal(counts.athleteMessages, 2)
  assert.equal(counts.unansweredMessages, 2)
})

test('ordre 3506: et coachsvar med mikrosekunder besvarer atletens besked', () => {
  const counts = summary({ ...options, messages: [
    message('a1', 'athlete', '2026-12-09T08:00:00.123456+00:00'),
    message('c1', 'coach', '2026-12-09T08:05:00.654321+00:00'),
  ] })
  assert.equal(counts.totalMessages, 2)
  assert.equal(counts.unansweredMessages, 0)
})

test('ordre 3506: ugegrænsen holder også med mikrosekunder', () => {
  const counts = summary({ ...options, messages: [
    message('foer', 'athlete', '2026-12-06T22:59:59.999999+00:00'),
    message('efter', 'athlete', '2026-12-13T23:00:00.000001+00:00'),
  ] })
  assert.equal(counts.totalMessages, 0)
})
