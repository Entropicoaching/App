// Ordre 2543: atletens notat vises som én afkortet linje på coachens klip-række. Syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { installCoachTabsFixture, baseProps } from './coachTabsFixture.mjs'
installCoachTabsFixture({ realReact: true })
const AnalyseTab = (await import('./AnalyseTab.jsx')).default
const draft = (id, session_context, extra = {}) => ({ id, client_analysis_id: id, athlete_id: 'synthetic-a', source_mode: 'athlete_submission',
  lift: 'squat', variation: 'competition', load_kg: 100, rpe: 8, reps_count: 3, status: 'draft', analysis_state: 'analyzed',
  analyzed_at: '2026-11-20T10:00:00Z', created_at: '2026-11-20T10:00:00Z', metrics: {}, athlete_feedback: {}, session_context, ...extra })
const render = rows => renderToStaticMarkup(createElement(AnalyseTab, baseProps({ videoAnalyses: rows, videoAnalysisLoading: false, videoAnalysisError: null, filteredVideoAnalyses: rows })))
const count = (html, s) => html.split(s).length - 1

test('2543 notat vises på den almindelige række', () => {
  const html = render([draft('a1', { athlete_note: 'Syntetisk: knæet føles ustabilt' })])
  assert.equal(count(html, 'Atletens notat: Syntetisk: knæet føles ustabilt'), 1)
})
test('2543 notat vises på awaiting_analysis-rækken', () => {
  const html = render([draft('a2', { athlete_note: 'Syntetisk: ryggen stram' }, { analysis_state: 'awaiting_analysis' })])
  assert.equal(count(html, 'Atletens notat: Syntetisk: ryggen stram'), 1)
})
test('2543 langt notat afkortes til én linje med ellipsis', () => {
  const html = render([draft('a3', { athlete_note: 'x'.repeat(1000) })])
  assert.match(html, /text-overflow:ellipsis/)
  assert.match(html, /white-space:nowrap/)
})
test('2543 null, tomt og mellemrum giver intet', () => {
  for (const sc of [null, undefined, {}, { athlete_note: '' }, { athlete_note: '   ' }, { athlete_note: 5 }]) {
    assert.equal(count(render([draft('a4', sc)]), 'Atletens notat'), 0)
    assert.equal(count(render([draft('a5', sc, { analysis_state: 'awaiting_analysis' })]), 'Atletens notat'), 0)
  }
})
