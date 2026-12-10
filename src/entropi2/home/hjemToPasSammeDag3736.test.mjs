// Ordre 3736: to pas samme dag følger session_order på Hjem; overlappende uger forbliver lukkede, men forklares.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import Home from './AthleteHome.mjs'
import { homeModel } from './homeModel.mjs'

const athlete = Object.freeze({ id: 'synthetic-athlete' })
const onsdag = new Date('2026-12-09T10:00:00+01:00')
const ex = (id, sets = 3) => ({ id, name: `Syntetisk ${id}`, sets, reps: 5 })
const pas = (id, weekday, order) => ({ id, title: `Syntetisk ${id}`, weekday, session_order: order, exercises: [ex(`${id}-e`)] })
const week = (id, start, sessions) => ({ id, athlete_id: athlete.id, week_number: 1, start_date: start, sessions })

test('3736: to pas samme dag i omvendt array-rækkefølge, Hjem viser det med laveste session_order', () => {
  const w = week('w1', '2026-12-07', [pas('pm', 2, 2), pas('am', 2, 1)])
  const hjem = homeModel({ allWeeks: [w], currentWeek: w, exerciseLogs: [], now: onsdag, athlete })
  assert.equal(hjem.kind, 'today')
  assert.equal(hjem.target?.session.id, 'am')
  // Er det første klaret, er det andet dagens pas.
  const logs = [1, 2, 3].map(n => ({ exercise_id: 'am-e', set_number: n }))
  assert.equal(homeModel({ allWeeks: [w], currentWeek: w, exerciseLogs: logs, now: onsdag, athlete }).target?.session.id, 'pm')
  // Ens session_order bevarer array-rækkefølgen, og ugen selv omrokeres ikke.
  const lige = week('w1', '2026-12-07', [pas('b', 2, 1), pas('a', 2, 1)])
  assert.equal(homeModel({ allWeeks: [lige], currentWeek: lige, exerciseLogs: [], now: onsdag, athlete }).target?.session.id, 'b')
  assert.deepEqual(w.sessions.map(s => s.id), ['pm', 'am'])
})

test('3736: overlappende uger er stadig lukkede, men Hjem siger hvorfor på dansk', () => {
  const a = week('wa', '2026-12-07', [pas('a', 2, 1)])
  const b = { ...week('wb', '2026-12-08', [pas('b', 2, 1)]), week_number: 2 }
  const hjem = homeModel({ allWeeks: [a, b], currentWeek: a, exerciseLogs: [], now: onsdag, athlete })
  assert.equal(hjem.kind, 'missing')
  assert.equal(hjem.target, null)
  assert.equal(hjem.reason, 'overlap')
  const html = renderToStaticMarkup(h(Home, { enabled: true, athlete, now: onsdag, allWeeks: [a, b], currentWeek: a, exerciseLogs: [], storage: null }))
  assert.match(html, /Kontakt din coach, ugerne overlapper\./)
  assert.doesNotMatch(html, /Start dagens pas|Start næste pas/)
  // Andre lukkede tilstande får ikke overlap-linjen.
  const fejl = homeModel({ allWeeks: [a], currentWeek: a, exerciseLogs: [], now: onsdag, athlete, programError: true })
  assert.equal(fejl.kind, 'missing')
  assert.equal(fejl.reason, undefined)
})
