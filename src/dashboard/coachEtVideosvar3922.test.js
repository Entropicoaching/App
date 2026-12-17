// ORDRE 3922: ét tryk pr. video. Send til atleten gemmer, godkender og deler i ét kald; fejl deler intet.
import test from 'node:test'
import assert from 'node:assert/strict'
import { app, nodes, text } from './coachSaveNextHarness.mjs'

const analysis = { id: 'v', athlete_id: 'a', status: 'draft', client_analysis_id: 'client', athlete_feedback: null }
const felter = { works: '', focus: 'Hold trykket', next_set: 'Skub gulvet væk', reply: '' }
const noop = () => {}
function backend(result) {
  const calls = []
  const api = { from() { return api }, update(payload) { calls.push(payload); return api }, eq() { return api }, is() { return api }, filter() { return api },
    select() { return api }, single: async () => typeof result === 'function' ? result(calls.at(-1)) : result }
  return { api, calls }
}
async function handler(db, draft) {
  const load = await app(db.api), { lavVideoReviewHandlinger } = await load('src/dashboard/videoReviewHandlinger.js')
  const state = { error: null, flash: [] }
  const h = lavVideoReviewHandlinger({ selectedAthlete: { id: 'a' }, videoAnalysisFeedbackDraft: draft, videoBaselines: [],
    setVideoAnalysisUpdatingId: noop, setVideoAnalysisReviewError: x => { state.error = x }, setVideoAnalyses: noop, setVideoAnalysisReview: noop,
    setVideoAnalysisFeedbackDraft: noop, setVideoAnalysisBaselineFindingId: noop, setVideoAnalysisFeedbackDirty: noop, setVideoAnalysisCloseWarning: noop,
    fetchVideoCoachHistory: async () => {}, fetchVideoReviewQueue: async () => {}, showFlash: (m, k) => state.flash.push(k) })
  return { h, state }
}
async function modal(props) {
  const load = await app({}), { default: View } = await load('src/dashboard/VideoReviewModal.jsx')
  const base = { selectedAthlete: { id: 'a', name: 'Test' }, videoAnalysisReview: analysis, videoAnalysisFeedbackDraft: felter, videoBaselines: [], videoAnalyses: [] }
  return nodes(View({ ...base, ...props }))
}
const knap = (tree, label) => tree.find(n => n.type === 'button' && text(n) === label)

test('3922: den bekræftede vej gemmer og deler i ét kald, og et skrevet svar følger med', async () => {
  const db = backend(p => ({ data: { ...analysis, ...p }, error: null }))
  const { h } = await handler(db, { ...felter, reply: 'Flot arbejde' })
  assert.equal(await h.saveVideoAnalysisFeedback(analysis, { confirmed: true }), true)
  assert.equal(db.calls.length, 1)
  assert.equal(db.calls[0].status, 'shared')
  assert.equal(db.calls[0].athlete_feedback.reply[0].text, 'Flot arbejde')
})
test('3922: fejler kaldet, markeres intet som delt og fejlen vises', async () => {
  const db = backend({ data: null, error: { message: 'offline' } })
  const { h, state } = await handler(db, felter)
  assert.equal(await h.saveVideoAnalysisFeedback(analysis, { confirmed: true }), false)
  assert.ok(state.error); assert.ok(state.flash.includes('error')); assert.ok(!state.flash.includes('success'))
})
test('3922: modalen har én primær Send-knap og ingen låst tilstand ved ugemte ændringer', async () => {
  const calls = []
  const tree = await modal({ saveApproveShareVideoAnalysis: a => calls.push(['del', a.id]), sendVideoReply: (a, t) => calls.push(['svar', t]),
    videoAnalysisFeedbackDirty: true })
  for (const gammel of ['Gem, godkend og del feedback', 'Send svar', 'Gem og næste']) assert.equal(tree.some(n => n.type === 'button' && text(n) === gammel), false, gammel)
  assert.equal(tree.filter(n => n.type === 'button' && text(n) === 'Send til atleten').length, 1)
  const send = knap(tree, 'Send til atleten'); assert.equal(send.props.disabled, false)
  send.props.onClick(); assert.deepEqual(calls, [['del', 'v']])
  assert.ok(knap(tree, 'Gem som kladde'))
})
test('3922: rent skriftligt svar sendes som svar; uden indhold er knappen låst', async () => {
  const calls = []
  const tree = await modal({ videoAnalysisFeedbackDraft: { works: '', focus: '', next_set: '', reply: 'Godt set' }, saveApproveShareVideoAnalysis: () => calls.push('del'),
    sendVideoReply: (a, t) => calls.push(t), videoAnalysisFeedbackDirty: true })
  knap(tree, 'Send til atleten').props.onClick(); assert.deepEqual(calls, ['Godt set'])
  const tom = await modal({ videoAnalysisFeedbackDraft: {}, saveApproveShareVideoAnalysis: noop, sendVideoReply: noop })
  assert.equal(knap(tom, 'Send til atleten').props.disabled, true)
})
// Ordre 4392: Send deler og fører coachen tilbage; kun Gem og næste går via næste-vejen.
test('3922/4392: med Gem og næste tændt går Gem og næste via næste-vejen, Send deler', async () => {
  let n = 0, delt = 0
  const tree = await modal({ saveNextAvailable: true, saveVideoAndNext: () => n++, saveApproveShareVideoAnalysis: () => { delt++; return false } })
  knap(tree, 'Gem og næste').props.onClick(); assert.equal(n, 1)
  await knap(tree, 'Send til atleten').props.onClick(); assert.equal(n, 1); assert.equal(delt, 1)
})
