// Ordre 3486: draft-next-week bruger dansk dato, giver ikke pas uden ugedag mandag
// og returnerer fejl fra weekday-opdateringen. Kun syntetiske data.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fallbackForecastStartDate } from '../../supabase/functions/_shared/forecastPlanTarget.js'
import {
  copenhagenDate,
  dayForSession,
  sessionWeekdayUpdates,
} from '../../supabase/functions/_shared/draftWeekDays.js'

const source = readFileSync(new URL('../../supabase/functions/draft-next-week/index.ts', import.meta.url), 'utf8')

test('F4: dato er dansk kalenderdato, også mellem kl. 00 og 02', () => {
  // Mandag 7. dec. 2026 kl. 00:30 dansk tid er søndag 23:30 UTC.
  const mondayNight = new Date('2026-12-06T23:30:00Z')
  assert.equal(copenhagenDate(mondayNight), '2026-12-07')
  // Sommertid: 1. juli kl. 01:30 dansk tid er 30. juni 23:30 UTC.
  assert.equal(copenhagenDate(new Date('2026-06-30T23:30:00Z')), '2026-07-01')
  assert.equal(copenhagenDate(new Date('2026-12-09T12:00:00Z')), '2026-12-09')
  // Næste mandag efter dansk mandag er ugen efter, ikke i dag.
  assert.equal(fallbackForecastStartDate(mondayNight), '2026-12-14')
  assert.equal(fallbackForecastStartDate(new Date('2026-12-09T12:00:00Z')), '2026-12-14')
  assert.equal(fallbackForecastStartDate(new Date('2026-12-13T22:30:00Z')), '2026-12-14')
})

test('F4: preview bruger dansk dato til kildeugen', () => {
  assert.doesNotMatch(source, /const today = new Date\(\)\.toISOString\(\)/)
  assert.match(source, /const today = copenhagenDate\(/)
})

test('F3: pas uden ugedag og uden dagsforkortelse får ikke mandag', () => {
  assert.equal(dayForSession({ weekday: null, title: 'Squat og bænk' }), null)
  assert.equal(dayForSession({ title: '' }), null)
  assert.equal(dayForSession({ weekday: 2, title: 'x' }), 'wednesday')
  assert.equal(dayForSession({ weekday: null, title: 'Tor: dødløft' }), 'thursday')
  assert.equal(dayForSession({ weekday: 0, title: 'Fre' }), 'monday')
})

test('F3: weekday skrives kun for pas med kendt dag, i RPC-rækkefølgen', () => {
  const payloadSessions = [
    { label: 'A', day: null },
    { label: 'B', day: 'friday' },
    { label: 'C' },
    { label: 'D', day: 'tuesday' },
  ]
  // RPC: kendte dage efter ugedag, ukendte sidst i input-rækkefølge.
  const dbSessions = [
    { id: 's-d', session_order: 0 },
    { id: 's-b', session_order: 1 },
    { id: 's-a', session_order: 2 },
    { id: 's-c', session_order: 3 },
  ]
  assert.deepEqual(sessionWeekdayUpdates(payloadSessions, dbSessions), [
    { id: 's-d', weekday: 1 },
    { id: 's-b', weekday: 4 },
  ])
  // Uge helt uden dage: ingen weekday skrives, rækkefølgen er input-rækkefølgen.
  assert.deepEqual(sessionWeekdayUpdates([{ label: 'A' }, { label: 'B' }], [
    { id: 'x', session_order: 0 }, { id: 'y', session_order: 1 },
  ]), [])
})

test('F3: fejl fra sessions-læsning og weekday-opdatering returneres', () => {
  assert.doesNotMatch(source, /if \(!error\) weekdaysSet\+\+/)
  assert.match(source, /weekday_errors/)
  assert.match(source, /error: sessReadErr/)
  assert.doesNotMatch(source, /DAY_FROM_PREFIX\[key\] \|\| "monday"/)
})
