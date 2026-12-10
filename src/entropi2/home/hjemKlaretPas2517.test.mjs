// Ordre 2517: klaret pas siger roligt hvor næste pas står, og foldens linjer viser sæt, reps og vægt.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import AthleteHome from './AthleteHome.mjs'

const athlete = Object.freeze({ id: 'synthetic-athlete', name: 'Testfornavn Testefternavn' })
const now = new Date('2026-11-03T12:00:00Z')
const week = exercises => ({ id: 'synthetic-week', athlete_id: athlete.id, start_date: '2026-11-02',
  sessions: [{ id: 'synthetic-session', weekday: 1, exercises }] })
const render = (w, extra) => renderToStaticMarkup(createElement(AthleteHome, { enabled: true, athlete, now,
  allWeeks: [w], currentWeek: w, exerciseLogs: [], ...extra }))
const card = html => html.slice(html.indexOf('data-u9-pas'), html.indexOf('data-week-sessions') > 0 ? html.indexOf('data-week-sessions') : undefined)
const lines = html => { const fold = html.slice(html.indexOf('data-home-session-details')); return [...fold.slice(0, fold.indexOf('</ul>')).matchAll(/<li[^>]*>(.*?)<\/li>/g)].map(m => m[1]) }

test('2517: klaret pas viser ikke "kontakt din coach", men hvor næste pas står', () => {
  const w = week([{ id: 'e1', name: 'Syntetisk løft', sets: 1 }])
  const html = render(w, { exerciseLogs: [{ athlete_id: athlete.id, exercise_id: 'e1', set_number: 1, logged_at: '2026-11-03T10:00:00Z' }] })
  assert.match(html, /Godt arbejde i dag/)
  assert.doesNotMatch(card(html), /kontakt din coach/)
  assert.match(card(html), /Næste pas står under Program\./)
})

test('2517: andre grene uden pas beholder den gamle tekst', () => {
  const html = render(week([{ id: 'e1', name: 'x', sets: 1 }]), { programError: true })
  assert.match(html, /Programmet kunne ikke hentes/)
  assert.doesNotMatch(html, /Næste pas står under Program/)
})

test('2517: foldens linjer viser sæt, reps og vægt, og udelader manglende felter uden tomme skilletegn', () => {
  const html = render(week([
    { id: 'e1', name: 'Syntetisk A', sets: 4, reps: 5, recommended_weight: 140 },
    { id: 'e2', name: 'Syntetisk B', sets: 3 },
    { id: 'e3', name: 'Syntetisk C', sets: 3, reps: '8-10', recommended_weight: 62.5 },
    { id: 'e4', name: 'Syntetisk D', sets: 2, recommended_weight: 20 },
  ]))
  assert.deepEqual(lines(html), ['Syntetisk A · 4 sæt × 5 · 140 kg', 'Syntetisk B · 3 sæt', 'Syntetisk C · 3 sæt × 8-10 · 62,5 kg', 'Syntetisk D · 2 sæt · 20 kg'])
  for (const l of lines(html)) assert.doesNotMatch(l, /·\s*$|·\s*·|^\s*·/)
})

// Ordre 3838: efter et lavet pas siger Hjem navn og dag på næste pas og har knappen Se i Program.
test('3838: klaret pas viser næste pas med titel og dag, og knappen Se i Program', () => {
  const w = { id: 'synthetic-week', athlete_id: athlete.id, start_date: '2026-11-02', sessions: [
    { id: 's1', weekday: 1, title: 'Syntetisk A', exercises: [{ id: 'e1', name: 'x', sets: 1 }] },
    { id: 's2', weekday: 3, title: 'Syntetisk B', exercises: [{ id: 'e2', name: 'y', sets: 1 }] }] }
  const html = render(w, { exerciseLogs: [{ athlete_id: athlete.id, exercise_id: 'e1', set_number: 1, logged_at: '2026-11-03T10:00:00Z' }] })
  assert.match(card(html), /Næste: Syntetisk B, torsdag 5\. nov\./)
  assert.doesNotMatch(card(html), /Næste pas står under Program/)
  assert.match(html, /Se i Program/)
})
