// Ordre 3667 (Marc 8. dec.: check-in lukker søndag kl. 24). En programuge, der ikke starter mandag (coachen kan vælge
// enhver startdato), må ikke åbne ugens check-in igen efter søndag kl. 24 under den nye kalenderuges nøgle.
import test from 'node:test'
import assert from 'node:assert/strict'
import { checkinVisning, programUge } from './checkinAabnerUge.mjs'

const ATLET = 'synthetic-a'
const onsdagsuge = { id: 'w1', athlete_id: ATLET, start_date: '2026-12-09', week_number: 1, sessions: [
  { id: 's1', title: 'Pas 1', weekday: 1, exercises: [{ id: 'e1', name: 'Squat', sets: 1 }] },
] }
const klaret = [{ athlete_id: ATLET, exercise_id: 'e1', set_number: 1, logged_at: '2026-12-10T10:00:00Z', skipped: false }]
const vis = now => checkinVisning({ uge: programUge({ enabled: true, athleteId: ATLET, allWeeks: [onsdagsuge], exerciseLogs: klaret, now }),
  sendt: false, lukket: false })

test('søndag kl. 23:30 er ugens check-in stadig åbent', () => {
  assert.equal(vis(new Date('2026-12-13T22:30:00Z')), 'aaben')
})

test('efter søndag kl. 24 åbner samme programuge ikke et nyt check-in', () => {
  assert.equal(vis(new Date('2026-12-13T23:30:00Z')), null, 'mandag 00:30')
  assert.equal(vis(new Date('2026-12-15T09:00:00Z')), null, 'tirsdag, programugens sidste dag')
})

test('søndag er sidste dag for linjen, når pas mangler i en ikke-mandagsuge', () => {
  const uge = programUge({ enabled: true, athleteId: ATLET, allWeeks: [onsdagsuge], exerciseLogs: [], now: new Date('2026-12-13T12:00:00Z') })
  assert.equal(checkinVisning({ uge, sendt: false, lukket: false }), 'linje')
})

test('mandagsuge uændret: åben torsdag, intet mandag efter', () => {
  const mandagsuge = { ...onsdagsuge, start_date: '2026-12-07' }
  const at = now => checkinVisning({ uge: programUge({ enabled: true, athleteId: ATLET, allWeeks: [mandagsuge], exerciseLogs: klaret, now }),
    sendt: false, lukket: false })
  assert.equal(at(new Date('2026-12-10T15:00:00Z')), 'aaben')
  assert.equal(at(new Date('2026-12-13T22:59:00Z')), 'aaben')
  assert.equal(at(new Date('2026-12-13T23:01:00Z')), null)
})
