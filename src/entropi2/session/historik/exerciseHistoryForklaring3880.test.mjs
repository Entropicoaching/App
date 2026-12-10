import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ExerciseHistoryView from './ExerciseHistoryView.mjs'
import { sessionHistoryProps } from './exerciseHistoryDom.mjs'

// 3880: 'Om historikken' og sætlinjen er skrevet i almindelige ord.
const ex = { id: 'lift', name: 'Løft' }, now = Date.parse('2026-11-04T12:00:00Z')
const row = (id, extra) => ({ id, athlete_id: 'synthetic-a', exercise_id: 'lift', set_number: 1, weight: 100,
  reps_completed: 5, rpe_actual: 8, logged_at: '2026-10-21T10:00:00Z', ...extra })
const render = rows => renderToStaticMarkup(h(ExerciseHistoryView,
  sessionHistoryProps({ athleteId: 'synthetic-a', exerciseLogs: rows }, ex, now)))

test('Om historikken bruger de nye sætninger og ingen fagord', () => {
  const html = render([row('a'), row('b', { logged_at: '2026-10-28T10:00:00Z' })])
  assert.match(html, /Her ser du dine sidste otte sæt i denne øvelse, nyeste først\. Kun tunge sæt med 1 til 8 gentagelser er med\. Lette sæt og lette uger er ikke med\./)
  assert.match(html, /Kurven er et skøn over, hvor meget du kunne løfte én gang, regnet ud fra vægt og gentagelser\. Den er ikke et testet maksimum\. Afstanden mellem datoerne passer med kalenderen\./)
  assert.doesNotMatch(html, /Epley| id |@ RPE|\(antaget\)/)
  assert.doesNotMatch(html, /–/)
})

test('sætlinjen viser RPE med gentagelser tilbage, og Pas lavet i ord', () => {
  const html = render([row('a'), row('b', { rpe_actual: 7.5, logged_at: '2026-10-22T10:00:00Z' }),
    row('c', { rpe_actual: 10, logged_at: '2026-10-23T10:00:00Z' }),
    row('d', { note: 'Pas lavet', logged_at: '2026-10-24T10:00:00Z' })])
  assert.match(html, /100 kg × 5 · RPE 8 \(stop med 2 gentagelser tilbage\)/)
  assert.match(html, /100 kg × 5 · RPE 7,5(?! \()/)
  assert.match(html, /· RPE 10 \(stop med 0 gentagelser tilbage\)/)
  assert.match(html, /\(gemt med Pas lavet, som planlagt\)/)
})
