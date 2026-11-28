// Ordre 2519: coachens ugenote vises på atletens Hjem; tom note giver ingen boks.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import AthleteHome from './AthleteHome.mjs'

const athlete = Object.freeze({ id: 'synthetic-athlete', name: 'Testfornavn Testefternavn' })
const now = new Date('2026-11-03T12:00:00Z')
const week = coach_note => ({ id: 'synthetic-week', athlete_id: athlete.id, start_date: '2026-11-02', coach_note,
  sessions: [{ id: 'synthetic-session', weekday: 1, exercises: [{ id: 'e1', name: 'Syntetisk løft', sets: 3, note: 'Øvelsesnote' }] }] })
const render = (w, extra) => renderToStaticMarkup(createElement(AthleteHome, { enabled: true, athlete, now,
  allWeeks: [w], currentWeek: w, exerciseLogs: [], ...extra }))

test('2519: note på aktiv uge vises under pas-kortet som "Fra din coach"', () => {
  const html = render(week('Skruet ned for volumen i denne uge.'))
  const i = html.indexOf('data-coach-ugenote')
  assert.ok(i > html.indexOf('data-u9-pas'))
  assert.match(html.slice(i), /Fra din coach/)
  assert.match(html.slice(i), /Skruet ned for volumen i denne uge\./)
  assert.doesNotMatch(html.slice(i, html.indexOf('</section>', i)), /<details/)
})

test('2519: tom eller blank note giver ingen boks', () => {
  for (const n of [undefined, null, '', '   ']) assert.doesNotMatch(render(week(n)), /data-coach-ugenote/)
})

test('2519: lang note foldes, og hele teksten findes', () => {
  const lang = 'Ord '.repeat(60).trim()
  const html = render(week(lang))
  const box = html.slice(html.indexOf('>', html.indexOf('data-coach-ugenote')) + 1, html.indexOf('</section>', html.indexOf('data-coach-ugenote')))
  assert.match(box, /<details/)
  assert.equal(box.replace(/<[^>]+>/g, ' ').replace(/Læs resten af noten|Fra din coach/g, '').replace(/\s+/g, ' ').trim(), lang)
})

test('2519: fejl i programmet viser ingen note', () => {
  assert.doesNotMatch(render(week('Note'), { programError: true }), /data-coach-ugenote/)
})
