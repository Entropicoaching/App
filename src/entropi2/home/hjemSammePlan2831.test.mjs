// Ordre 2831: Entropi 2 Hjem viser top + back-off med samme planlinje som Dagens pas.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import AthleteHome from './AthleteHome.mjs'

const athlete = Object.freeze({ id: 'synthetic-athlete', name: 'Testfornavn Testefternavn' })
const now = new Date('2026-11-03T12:00:00Z')
const week = exercises => ({ id: 'synthetic-week', athlete_id: athlete.id, start_date: '2026-11-02',
  sessions: [{ id: 'synthetic-session', weekday: 1, exercises }] })
const render = w => renderToStaticMarkup(createElement(AthleteHome, { enabled: true, athlete, now,
  allWeeks: [w], currentWeek: w, exerciseLogs: [] }))
const lines = html => { const fold = html.slice(html.indexOf('data-home-session-details')); return [...fold.slice(0, fold.indexOf('</ul>')).matchAll(/<li[^>]*>(.*?)<\/li>/g)].map(m => m[1]) }

test('2831: top 1x3 @8 og back-off 3x5 RPE 7 giver samme planlinje som Dagens pas', () => {
  const html = render(week([
    { id: 'a', name: 'Squat (Top)', sets: 1, reps: 3, intensity: '@8', recommended_weight: 150 },
    { id: 'b', name: 'Squat (Backoff)', sets: 3, reps: 5, intensity: 'RPE 7', recommended_weight: 130 },
    { id: 'c', name: 'Syntetisk C', sets: 3, reps: 8, intensity: 'RPE 8' }]))
  assert.deepEqual(lines(html), ['Squat · Plan: 1x3 @8 + 3x5 RPE 7 · 150 kg / 130 kg', 'Syntetisk C · 3 sæt × 8 · RPE 8'])
})

test('2831: top og back-off uden vægt og intensitet', () => {
  const html = render(week([
    { id: 'a', name: 'Squat - top set', sets: 1, reps: 3 },
    { id: 'b', name: 'Squat - back-off set', sets: 3, reps: 5 }]))
  assert.deepEqual(lines(html), ['Squat · Plan: 1x3 + 3x5'])
})
