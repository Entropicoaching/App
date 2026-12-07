// Ordre 2981: på stævnedagen er der én stævneindgang på Hjem; dagens pas står under og uden den store knap.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import AthleteHome from './AthleteHome.mjs'

const week = { id: 'synthetic-week', athlete_id: 'synthetic-athlete', week_number: 5, start_date: '2026-11-30',
  sessions: [{ id: 'synthetic-session', weekday: 6, title: 'Syntetisk pas', exercises: [{ id: 'a', name: 'Syntetisk A', sets: 3 }] }] }
const now = new Date('2026-12-05T10:00:00Z')
const render = (competition_date, extra = {}) => renderToStaticMarkup(createElement(AthleteHome, {
  enabled: true, athlete: { id: 'synthetic-athlete', name: 'Testfornavn', competition_date }, now, allWeeks: [week], currentWeek: week,
  exerciseLogs: [], setTab: () => {}, ...extra }))

test('2981: stævnedag giver ikke det gamle stævnekort, og pas-knappen er ikke den store primære', () => {
  const html = render('2026-12-05')
  assert.doesNotMatch(html, /data-staevne-home/)
  assert.doesNotMatch(html, /Se Stævne/)
  assert.match(html, /data-pas-start/)
  assert.match(html, /Start (dagens|næste) pas/)
  assert.ok(html.indexOf('data-pas-start') > 0)
})

test('2981: stævnedagens pas-knap har sekundær stil (ingen amber primær)', () => {
  const dag = render('2026-12-05'), anden = render('2026-12-20')
  const style = html => html.match(/<button[^>]*style="([^"]*)"[^>]*data-pas-start/)?.[1]
  assert.ok(style(dag) && style(anden))
  assert.notEqual(style(dag), style(anden))
})

test('2981: anden dag er Hjem uændret, også det gamle kort før stævnet', () => {
  const html = render('2026-12-20')
  assert.match(html, /data-staevne-home/)
  assert.match(html, /15 dage til stævne/)
  assert.doesNotMatch(render(null), /data-staevne-home/)
})

test('2981: uden Entropi 2-kortet (skrivebeskyttet) vises det gamle kort som i dag', () => {
  assert.match(render('2026-12-05', { readOnly: true }), /data-staevne-home/)
})
