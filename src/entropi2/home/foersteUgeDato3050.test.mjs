// Ordre 3050 (3040 fund 1): inviteret onsdag ligger første uge fra næste mandag; Hjem siger dag og dato ved passet
// og én linje om, hvornår ugen starter. Uge i gang: intet nyt. Anden uge: kun dag og dato.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import AthleteHome from './AthleteHome.mjs'
import { kommendeUgeDato } from './kommendeUgeDato.mjs'

const ONSDAG = new Date('2026-12-09T12:00:00Z')
const uge = (id, week_number, start_date, sessions) => ({ id, week_number, start_date,
  sessions: sessions.map((s, i) => ({ id: `${id}-s${i}`, title: `Dag ${i + 1}`, session_order: i, exercises: [{ id: `${id}-e${i}`, name: 'Squat', sets: 3 }], ...s })) })
const base = { enabled: true, athlete: { id: 'synthetic-athlete', name: 'Testfornavn', onboarding_completed_at: '2026-12-09' }, now: ONSDAG,
  exerciseLogs: [], storage: { getItem: () => null }, setTab() {}, onStartSession() {} }
const render = (allWeeks, currentWeek = allWeeks[0], extra = {}) => {
  const page = renderToStaticMarkup(h(AthleteHome, { ...base, allWeeks, currentWeek, ...extra }))
  return page.slice(page.indexOf('data-u9-pas'), page.indexOf('Se mit program'))
}

test('3050: uge starter om 5 dage viser dag og dato ved passet og linjen om første uge; knappen er uændret', () => {
  const html = render([uge('w1', 1, '2026-12-14', [{}, {}])])
  assert.match(html, /data-kommende-dato="">Mandag 14\. dec\.</)
  assert.match(html, /data-foerste-uge="">Din første uge starter mandag 14\. dec\.</)
  assert.match(html, />Start næste pas</)
})

test('3050: fast ugedag bruger passets dag; ugens start står i linjen', () => {
  const html = render([uge('w1', 1, '2026-12-14', [{ weekday: 2 }])])
  assert.match(html, /data-kommende-dato="">Onsdag 16\. dec\.</)
  assert.match(html, /Din første uge starter mandag 14\. dec\./)
})

test('3050: uge i gang viser intet nyt', () => {
  const html = render([uge('w1', 1, '2026-12-07', [{}])])
  assert.doesNotMatch(html, /data-kommende-dato|data-foerste-uge|Din første uge/)
  const fast = render([uge('w1', 1, '2026-12-07', [{ weekday: 4 }])])
  assert.doesNotMatch(fast, /data-kommende-dato|data-foerste-uge/)
  assert.match(fast, /11\. dec\./)
})

test('3050: anden uge viser kun dag og dato', () => {
  const w1 = uge('w1', 1, '2026-12-07', [{ weekday: 0 }])
  const w2 = uge('w2', 2, '2026-12-14', [{}])
  const html = render([w1, w2], w1, { exerciseLogs: [{ exercise_id: 'w1-e0', set_number: 1, athlete_id: 'synthetic-athlete' },
    { exercise_id: 'w1-e0', set_number: 2, athlete_id: 'synthetic-athlete' }, { exercise_id: 'w1-e0', set_number: 3, athlete_id: 'synthetic-athlete' }] })
  assert.match(html, /data-kommende-dato="">Mandag 14\. dec\.</)
  assert.doesNotMatch(html, /data-foerste-uge|Din første uge/)
})

test('3050: ukendt dato eller ødelagt model giver intet nyt', () => {
  assert.equal(kommendeUgeDato({ kind: 'next', today: '2026-12-09', date: null, target: { week: { id: 'w', start_date: null }, session: {} } }, []), null)
  assert.equal(kommendeUgeDato({ kind: 'next', today: '2026-12-09', target: { week: { id: 'w', start_date: '2026-02-30' }, session: {} } }, []), null)
  assert.equal(kommendeUgeDato({ kind: 'today', today: '2026-12-09' }, []), null)
  assert.equal(kommendeUgeDato(null, null), null)
  const fælde = { kind: 'next', today: '2026-12-09', get target() { throw new Error('læsefejl') } }
  assert.equal(kommendeUgeDato(fælde, []), null)
  const html = render([uge('w1', 1, null, [{}])])
  assert.doesNotMatch(html, /data-kommende-dato|data-foerste-uge/)
})
