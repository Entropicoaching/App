// Ordre 2578: granskningsvinduet viser videoens kvalitetsflag som chips. Syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { app, nodes, text, normalized } from './coachRydHarness.mjs'
const load = await app()
const Modal = await load('VideoReviewModal.jsx')
const props = flags => ({ selectedAthlete: { id: 'synthetic' }, videoBaselines: [], videoAnalyses: [], videoAnalysisFeedbackDraft: {},
  videoAnalysisReview: { id: 'synthetic-review', status: 'draft', lift: 'squat', athlete_feedback: {}, ...(flags === undefined ? {} : { quality_flags: flags }) } })
const count = (tree, s) => nodes(tree).filter(n => text(n) === s).length
const DAEKNING = 'Sporingen dækker ikke hele løftet'
const USIKKER = 'Usikker sporing'

test('2578 kendte flag giver én chip hver', () => {
  const begge = Modal(props(['tracking_coverage_low', 'tracking_confidence_low']))
  assert.equal(count(begge, DAEKNING), 1)
  assert.equal(count(begge, USIKKER), 1)
  assert.equal(count(Modal(props(['tracking_coverage_low'])), USIKKER), 0)
  assert.equal(count(Modal(props(['tracking_confidence_low'])), DAEKNING), 0)
})
test('2578 dubletter vises én gang og ukendte flag vises ikke', () => {
  const t = Modal(props(['tracking_coverage_low', 'tracking_coverage_low', 'noget_ukendt', 'constructor', null, 7]))
  assert.equal(count(t, DAEKNING), 1)
  assert.ok(!text(t).includes('noget_ukendt'))
})
test('2578 tom, null eller manglende liste giver ingen ekstra elementer', () => {
  const uden = normalized(Modal(props(undefined)))
  for (const f of [[], null, 'tracking_coverage_low', ['noget_ukendt']]) assert.deepEqual(normalized(Modal(props(f))), uden)
  assert.ok(!text(Modal(props(undefined))).includes(DAEKNING))
})
