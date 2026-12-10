// Ordre 3856 (Marc 10. dec., dom 3667): check-in følger programugen, også når den ikke starter mandag. Én check-in pr.
// programuge (nøglen er mandagen i kalenderugen, hvor programugen starter; tabellen kræver mandag), og den lukker
// ved programugens sidste dag kl. 24.
import test from 'node:test'
import assert from 'node:assert/strict'
import { checkinVisning, programUge } from './checkinAabnerUge.mjs'
import { homeCheckInScope, programUgeStart } from './homeCheckInModel.mjs'

const ATLET = 'synthetic-a'
const onsdagsuge = { id: 'w1', athlete_id: ATLET, start_date: '2026-12-09', week_number: 1, sessions: [
  { id: 's1', title: 'Pas 1', weekday: 1, exercises: [{ id: 'e1', name: 'Squat', sets: 1 }] },
] }
const naesteOnsdagsuge = { ...onsdagsuge, id: 'w2', start_date: '2026-12-16', week_number: 2 }
const klaret = [{ athlete_id: ATLET, exercise_id: 'e1', set_number: 1, logged_at: '2026-12-10T10:00:00Z', skipped: false }]
const vis = now => checkinVisning({ uge: programUge({ enabled: true, athleteId: ATLET, allWeeks: [onsdagsuge], exerciseLogs: klaret, now }),
  sendt: false, lukket: false })
const noegle = now => homeCheckInScope({ enabled: true, athleteId: ATLET, now, allWeeks: [onsdagsuge, naesteOnsdagsuge] })?.weekStart

test('onsdagsuge: check-in står åbent hen over søndag og til programugens sidste dag kl. 24', () => {
  assert.equal(vis(new Date('2026-12-13T22:30:00Z')), 'aaben', 'søndag aften')
  assert.equal(vis(new Date('2026-12-14T09:00:00Z')), 'aaben', 'mandag')
  assert.equal(vis(new Date('2026-12-15T22:59:00Z')), 'aaben', 'tirsdag 23:59, sidste dag')
  assert.equal(vis(new Date('2026-12-15T23:01:00Z')), null, 'onsdag 00:01 er næste programuge')
})

test('én nøgle for hele programugen, også efter kalenderugens skift', () => {
  for (const at of ['2026-12-09T08:00:00Z', '2026-12-13T22:30:00Z', '2026-12-14T09:00:00Z', '2026-12-15T22:59:00Z'])
    assert.equal(noegle(new Date(at)), '2026-12-07', at)
  assert.equal(noegle(new Date('2026-12-15T23:01:00Z')), '2026-12-14')
})

test('linjen "mangler" falder på programugens sidste dag, når pas mangler', () => {
  const uge = now => programUge({ enabled: true, athleteId: ATLET, allWeeks: [onsdagsuge], exerciseLogs: [], now })
  assert.equal(checkinVisning({ uge: uge(new Date('2026-12-13T12:00:00Z')), sendt: false, lukket: false }), null, 'søndag')
  assert.equal(checkinVisning({ uge: uge(new Date('2026-12-15T12:00:00Z')), sendt: false, lukket: false }), 'linje', 'tirsdag')
})

test('mandagsuge uændret: åben torsdag og søndag, intet mandag efter, nøglen er mandagen', () => {
  const mandagsuge = { ...onsdagsuge, start_date: '2026-12-07' }
  const at = now => checkinVisning({ uge: programUge({ enabled: true, athleteId: ATLET, allWeeks: [mandagsuge], exerciseLogs: klaret, now }),
    sendt: false, lukket: false })
  assert.equal(at(new Date('2026-12-10T15:00:00Z')), 'aaben')
  assert.equal(at(new Date('2026-12-13T22:59:00Z')), 'aaben')
  assert.equal(at(new Date('2026-12-13T23:01:00Z')), null)
  assert.equal(homeCheckInScope({ enabled: true, athleteId: ATLET, now: new Date('2026-12-10T15:00:00Z'), allWeeks: [mandagsuge] }).weekStart, '2026-12-07')
})

test('uden entydig programuge gælder kalenderugens mandag', () => {
  assert.equal(programUgeStart(undefined, '2026-12-10'), null)
  assert.equal(programUgeStart([], '2026-12-10'), null)
  assert.equal(programUgeStart([onsdagsuge, { ...onsdagsuge, id: 'w9', start_date: '2026-12-08' }], '2026-12-10'), null, 'to uger dækker dagen')
  assert.equal(homeCheckInScope({ enabled: true, athleteId: ATLET, now: new Date('2026-12-10T15:00:00Z') }).weekStart, '2026-12-07')
})
