// Ordre 3735: Start pas lige efter midnat gør ikke intet; Hjem tegnes igen og siger det på dansk.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { homeModel, startHomeSession } from './homeModel.mjs'
import AthleteHome, { startVedTryk } from './AthleteHome.mjs'

const athlete = Object.freeze({ id: 'synthetic-athlete', name: 'Testfornavn' })
const week = { id: 'synthetic-week', athlete_id: athlete.id, week_number: 1, start_date: '2026-12-07',
  sessions: [
    { id: 'ons', weekday: 2, exercises: [{ id: 'a', name: 'Syntetisk A', sets: 3, reps: 5 }] },
    { id: 'tor', weekday: 3, exercises: [{ id: 'b', name: 'Syntetisk B', sets: 3, reps: 5 }] }] }
const props = now => ({ enabled: true, athlete, now, allWeeks: [week], currentWeek: week, exerciseLogs: [], setTab: () => {} })
const foerMidnat = new Date('2026-12-09T23:59:50+01:00')
const efterMidnat = new Date('2026-12-10T00:00:10+01:00')

test('3735: kortet fra før midnat afvises stadig ved tryk efter midnat (ingen skrivning på forkert dag)', () => {
  const started = []
  const p = { ...props(foerMidnat), onStartSession: (...a) => { started.push(a) } }
  const shown = homeModel(p)
  assert.equal(shown.target.session.id, 'ons')
  assert.equal(startHomeSession(p, shown, efterMidnat), false)
  assert.deepEqual(started, [])
  // Efter genindlæsning på den nye dag virker Start.
  assert.equal(startHomeSession(p, homeModel({ ...p, now: efterMidnat }), efterMidnat), true)
  assert.deepEqual(started, [['tor', 'synthetic-week']])
})

test('3735: dagen beregnes igen ved tryk, skiftet dag melder det og starter intet', () => {
  const started = [], meldt = []
  const p = { ...props(foerMidnat), onStartSession: (...a) => { started.push(a) } }
  const shown = homeModel(p)
  assert.equal(startVedTryk(p, shown, efterMidnat, v => meldt.push(v)), false)
  assert.deepEqual(meldt, [true])
  assert.deepEqual(started, [])
  assert.equal(startVedTryk(p, shown, foerMidnat, v => meldt.push(v)), true)
  assert.deepEqual(meldt, [true, false])
  assert.deepEqual(started, [['ons', 'synthetic-week']])
})

test('3735: normal tegning viser ikke dagsskifte-linjen', () => {
  const html = renderToStaticMarkup(createElement(AthleteHome, { ...props(foerMidnat), onStartSession: () => {} }))
  assert.match(html, /data-pas-start/)
  assert.doesNotMatch(html, /data-dag-skiftet/)
})
