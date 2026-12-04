// Ordre 2902: Hjem viser "Næste uges program er klar" kun når en senere uge med pas findes.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import AthleteHome from './AthleteHome.mjs'
import { naesteUgeKlar } from './naesteUgeLinje.mjs'

const athlete = Object.freeze({ id: 'synthetic-athlete', name: 'Testfornavn Testefternavn' })
const now = new Date('2026-11-03T12:00:00Z')
const uge = (id, nr, start, pas = 1) => ({ id, athlete_id: athlete.id, week_number: nr, start_date: start,
  sessions: Array.from({ length: pas }, (_, i) => ({ id: `${id}-s${i}`, weekday: i, exercises: [{ id: `${id}-e${i}`, name: 'Syntetisk løft', sets: 3 }] })) })
const render = (allWeeks, currentWeek, extra) => renderToStaticMarkup(createElement(AthleteHome, { enabled: true, athlete, now,
  allWeeks, currentWeek, exerciseLogs: [], setTab: () => {}, ...extra }))

test('2902: uge to med pas giver linjen, med knap til Program', () => {
  const w1 = uge('w1', 1, '2026-11-02'), w2 = uge('w2', 2, '2026-11-09')
  const html = render([w1, w2], w1)
  assert.match(html, /data-naeste-uge/)
  assert.match(html, /Næste uges program er klar · Se ugen/)
})

test('2902: ingen næste uge giver ingen linje', () => {
  const w1 = uge('w1', 1, '2026-11-02')
  assert.doesNotMatch(render([w1], w1), /data-naeste-uge/)
})

test('2902: næste uge uden pas giver ingen linje', () => {
  const w1 = uge('w1', 1, '2026-11-02')
  assert.doesNotMatch(render([w1, uge('w2', 2, '2026-11-09', 0)], w1), /data-naeste-uge/)
})

test('2902: linjen er væk, når ugen er begyndt', () => {
  const w1 = uge('w1', 1, '2026-10-26'), w2 = uge('w2', 2, '2026-11-02')
  assert.doesNotMatch(render([w1, w2], w2), /data-naeste-uge/)
  assert.equal(naesteUgeKlar({ allWeeks: [w1, w2], currentWeek: w2, now }), null)
})

test('2902: uden datoer tæller højere ugenummer; programfejl og coachens egen træning viser intet', () => {
  const a = { ...uge('w1', 1, undefined) }, b = { ...uge('w2', 2, undefined) }
  delete a.start_date; delete b.start_date
  assert.equal(naesteUgeKlar({ allWeeks: [a, b], currentWeek: a, now })?.id, 'w2')
  const w1 = uge('w1', 1, '2026-11-02'), w2 = uge('w2', 2, '2026-11-09')
  assert.doesNotMatch(render([w1, w2], w1, { programError: true }), /data-naeste-uge/)
  assert.doesNotMatch(render([w1, w2], w1, { coachOwnTraining: true }), /data-naeste-uge/)
})
