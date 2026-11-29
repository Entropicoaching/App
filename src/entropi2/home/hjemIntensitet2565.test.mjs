// Ordre 2565: foldens linje viser coachens intensitet efter vægten, kun når feltet findes.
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

test('2565: RPE, procent og fri tekst vises efter vægten', () => {
  const html = render(week([
    { id: 'a', name: 'Syntetisk A', sets: 4, reps: 5, recommended_weight: 140, intensity: 'RPE 8' },
    { id: 'b', name: 'Syntetisk B', sets: 3, reps: 5, recommended_weight: 100, intensity: '80%' },
    { id: 'c', name: 'Syntetisk C', sets: 2, intensity: '  30 sek ' }]))
  assert.deepEqual(lines(html), ['Syntetisk A · 4 sæt × 5 · 140 kg · RPE 8', 'Syntetisk B · 3 sæt × 5 · 100 kg · 80%', 'Syntetisk C · 2 sæt · 30 sek'])
})

test('2565: uden intensity og med tom streng er linjen uændret', () => {
  const html = render(week([
    { id: 'a', name: 'Syntetisk A', sets: 4, reps: 5, recommended_weight: 140 },
    { id: 'b', name: 'Syntetisk B', sets: 3, intensity: '' },
    { id: 'c', name: 'Syntetisk C', sets: 3, intensity: '   ' },
    { id: 'd', name: 'Syntetisk D', sets: 3, intensity: null }]))
  assert.deepEqual(lines(html), ['Syntetisk A · 4 sæt × 5 · 140 kg', 'Syntetisk B · 3 sæt', 'Syntetisk C · 3 sæt', 'Syntetisk D · 3 sæt'])
})

test('2565: står intensiteten allerede i linjen, tilføjes den ikke igen', () => {
  const html = render(week([{ id: 'a', name: 'Syntetisk RPE 8', sets: 4, intensity: 'RPE 8' }]))
  assert.deepEqual(lines(html), ['Syntetisk RPE 8 · 4 sæt'])
})
