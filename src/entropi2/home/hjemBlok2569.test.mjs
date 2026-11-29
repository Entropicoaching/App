// Ordre 2569: Hjem viser blokkens navn ved ugen, kun når navnet findes.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import AthleteHome from './AthleteHome.mjs'

const athlete = Object.freeze({ id: 'synthetic-athlete', name: 'Testfornavn Testefternavn' })
const now = new Date('2026-11-03T12:00:00Z')
const render = extra => {
  const w = { id: 'synthetic-week', athlete_id: athlete.id, week_number: 5, start_date: '2026-11-02',
    sessions: [{ id: 'synthetic-session', weekday: 1, exercises: [{ id: 'a', name: 'Syntetisk A', sets: 3 }] }], ...extra }
  return renderToStaticMarkup(createElement(AthleteHome, { enabled: true, athlete, now, allWeeks: [w], currentWeek: w, exerciseLogs: [] }))
}

test('2569: blokkens navn står efter ugen, én gang', () => {
  const html = render({ block_name: 'Opbygning' })
  assert.equal(html.split('Uge 5 · Opbygning').length - 1, 1)
  assert.equal(html.split('Opbygning').length - 1, 1)
})

test('2569: navnet trimmes og tegn escapes', () => {
  assert.ok(render({ block_name: '  Styrke  ' }).includes('>Uge 5 · Styrke<'))
  assert.ok(render({ block_name: 'A<b>' }).includes('Uge 5 · A&lt;b&gt;'))
})

test('2569: tom, mellemrum, null og ikke-tekst giver uændret Uge N', () => {
  for (const block_name of ['', '   ', null, undefined, 7, {}]) {
    const html = render({ block_name })
    assert.ok(html.includes('>Uge 5<'), String(block_name))
    assert.ok(!html.includes('·</p>') && !html.includes('Uge 5 ·'))
  }
})
