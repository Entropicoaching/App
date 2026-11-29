// Ordre 2566: klip-kortet viser hvilket sæt klippet hører til. Syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { installCoachTabsFixture, baseProps } from './coachTabsFixture.mjs'
installCoachTabsFixture({ realReact: true })
const AnalyseTab = (await import('./AnalyseTab.jsx')).default
const nu = new Date().toISOString()
const klip = (id, extra = {}) => ({ id, client_analysis_id: id, athlete_id: 'synthetic-a', source_mode: 'athlete_submission',
  lift: 'bench', variation: 'competition', load_kg: 100, rpe: 8, reps_count: 3, status: 'draft', analysis_state: 'analyzed',
  analyzed_at: nu, created_at: nu, metrics: {}, athlete_feedback: {}, session_context: {}, ...extra })
const saet = (extra = {}) => ({ video_set: { set_id: 's1', set_key: 'k1', set_number: 2, exercise_id: 'e1', exercise_name: 'Bænkpres', lift: 'bench', load_kg: 100, reps: 5, ...extra } })
const render = rows => renderToStaticMarkup(createElement(AnalyseTab, baseProps({ videoAnalyses: rows, videoAnalysisLoading: false, videoAnalysisError: null, filteredVideoAnalyses: rows })))
const count = (html, s) => html.split(s).length - 1
const LINJE = 'Bænkpres · sæt 2 · 100 kg · 5 gentagelser'

test('2566 afventer med video_set viser sætlinjen én gang og kg kun dér', () => {
  const html = render([klip('a1', { analysis_state: 'awaiting_analysis', session_context: saet() })])
  assert.equal(count(html, LINJE), 1)
  assert.equal(count(html, '100 kg'), 1)
  assert.equal(count(html, 'Afventer sporing'), 1)
})
test('2566 afventer uden video_set ser ud som før', () => {
  const html = render([klip('a2', { analysis_state: 'awaiting_analysis' })])
  assert.equal(count(html, 'data-klip-saet'), 0)
  assert.equal(count(html, ' · 100 kg'), 1)
})
test('2566 analyseret med video_set viser sætlinjen én gang uden dobbelt kg eller reps', () => {
  const html = render([klip('b1', { reps_count: 5, session_context: saet() })])
  assert.equal(count(html, LINJE), 1)
  assert.equal(count(html, '100 kg'), 1)
  assert.equal(count(html, '5 reps'), 0)
})
test('2566 analyseret med anden målt reps beholder målingen', () => {
  const html = render([klip('b2', { reps_count: 3, session_context: saet() })])
  assert.equal(count(html, LINJE), 1)
  assert.equal(count(html, '3 reps'), 1)
})
test('2566 analyseret uden video_set ser ud som før', () => {
  const html = render([klip('b3')])
  assert.equal(count(html, 'data-klip-saet'), 0)
  assert.equal(count(html, '100 kg'), 1)
  assert.equal(count(html, '3 reps'), 1)
})
test('2566 video_set uden sætnummer giver ingen sætlinje', () => {
  for (const ctx of [saet({ set_number: null }), saet({ set_number: undefined })]) {
    assert.equal(count(render([klip('c1', { session_context: ctx })]), 'data-klip-saet'), 0)
    assert.equal(count(render([klip('c2', { analysis_state: 'awaiting_analysis', session_context: ctx })]), 'data-klip-saet'), 0)
  }
})
