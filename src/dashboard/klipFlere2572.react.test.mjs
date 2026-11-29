// Ordre 2572: klip-rækken siger "N flere klip" under listen, når flere end de viste findes. Syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { installCoachTabsFixture, baseProps } from './coachTabsFixture.mjs'
installCoachTabsFixture({ realReact: true })
const AnalyseTab = (await import('./AnalyseTab.jsx')).default
const klip = (id, lift = 'squat') => ({ id, client_analysis_id: id, athlete_id: 'synthetic-a', source_mode: 'athlete_submission',
  lift, variation: 'competition', load_kg: 100, rpe: 8, reps_count: 3, status: 'draft', analysis_state: 'analyzed',
  analyzed_at: new Date().toISOString(), created_at: new Date().toISOString(), metrics: {}, athlete_feedback: {}, session_context: {} })
const rows = (n, lift) => Array.from({ length: n }, (_, i) => klip(`k${i}`, lift))
const render = (list, extra = {}) => renderToStaticMarkup(createElement(AnalyseTab, baseProps({ videoAnalyses: list, videoAnalysisLoading: false, videoAnalysisError: null, ...extra })))
const count = (html, s) => html.split(s).length - 1

test('2572 mobil: 6 klip giver "2 flere klip" én gang og alle 6 kort findes', () => {
  const html = render(rows(6), { isMobile: true })
  assert.equal(count(html, '2 flere klip'), 1)
  assert.equal(count(html, 'Gennemgå måling'), 6)
})
test('2572 desktop: 10 klip giver "2 flere klip", 8 klip giver ingen linje', () => {
  assert.equal(count(render(rows(10), { isMobile: false }), '2 flere klip'), 1)
  assert.equal(count(render(rows(8), { isMobile: false }), 'flere klip'), 0)
})
test('2572 alle vises: ingen linje', () => {
  assert.equal(count(render(rows(4), { isMobile: true }), 'flere klip'), 0)
  assert.equal(count(render(rows(1), { isMobile: true }), 'flere klip'), 0)
})
test('2572 tallet følger det valgte løft', () => {
  const list = [...rows(7, 'squat'), ...Array.from({ length: 3 }, (_, i) => klip(`b${i}`, 'bench'))]
  assert.equal(count(render(list, { isMobile: true, videoLiftFilter: 'squat' }), '3 flere klip'), 1)
  assert.equal(count(render(list, { isMobile: true, videoLiftFilter: 'bench' }), 'flere klip'), 0)
})
