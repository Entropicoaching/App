// Ordre 2560: klip-rækken viser usikker sporing og hvor længe et kladde-klip har ventet. Syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { installCoachTabsFixture, baseProps } from './coachTabsFixture.mjs'
installCoachTabsFixture({ realReact: true })
const AnalyseTab = (await import('./AnalyseTab.jsx')).default
const dageTilbage = n => new Date(Date.now() - n * 86400000).toISOString()
const klip = (id, extra = {}) => ({ id, client_analysis_id: id, athlete_id: 'synthetic-a', source_mode: 'athlete_submission',
  lift: 'squat', variation: 'competition', load_kg: 100, rpe: 8, reps_count: 3, status: 'draft', analysis_state: 'analyzed',
  analyzed_at: dageTilbage(0), created_at: dageTilbage(0), metrics: {}, athlete_feedback: {}, session_context: {}, ...extra })
const render = rows => renderToStaticMarkup(createElement(AnalyseTab, baseProps({ videoAnalyses: rows, videoAnalysisLoading: false, videoAnalysisError: null, filteredVideoAnalyses: rows })))
const count = (html, s) => html.split(s).length - 1

test('2560 usikker sporing over grænsen vises én gang', () => {
  assert.equal(count(render([klip('u1', { low_conf_pct: 16 })]), 'Usikker sporing'), 1)
  assert.equal(count(render([klip('u2', { position_quality_pct: 26 })]), 'Usikker sporing'), 1)
  assert.equal(count(render([klip('u3', { low_conf_pct: 30, position_quality_pct: 40 })]), 'Usikker sporing'), 1)
})
test('2560 under eller på grænsen og null giver intet', () => {
  for (const x of [{ low_conf_pct: 15 }, { position_quality_pct: 25 }, { low_conf_pct: 3, position_quality_pct: 4 },
    { low_conf_pct: null, position_quality_pct: null }, {}]) assert.equal(count(render([klip('n', x)]), 'Usikker sporing'), 0)
})
test('2560 kladde venter 0, 1 og 5 dage', () => {
  assert.equal(count(render([klip('v0')]), 'Venter på dig'), 0)
  const et = render([klip('v1', { created_at: dageTilbage(1) })])
  assert.equal(count(et, 'Venter på dig i 1 dag'), 1)
  assert.equal(count(et, 'Venter på dig i 1 dage'), 0)
  assert.equal(count(render([klip('v5', { created_at: dageTilbage(5) })]), 'Venter på dig i 5 dage'), 1)
})
test('2560 delt klip og manglende dato får ingen ventelinje', () => {
  for (const status of ['coach_approved', 'invalid']) assert.equal(count(render([klip('d', { status, created_at: dageTilbage(5) })]), 'Venter på dig'), 0)
  assert.equal(count(render([klip('x', { created_at: null })]), 'Venter på dig'), 0)
})
test('2560 notatet fra 2543 står uændret', () => {
  const html = render([klip('k', { session_context: { athlete_note: 'Syntetisk notat' }, low_conf_pct: 20, created_at: dageTilbage(2) })])
  assert.equal(count(html, 'Atletens notat: Syntetisk notat'), 1)
})
