import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createSendReplyHandler, videoReplyPayload, videoReplyText } from './videoSaveApproveShare.mjs'
import { feedbackText } from '../entropi2/conversation/conversationModel.mjs'
import { videoCoachFeedbackDraft } from './coachVideoHjaelp.js'

const analysis = { id: 'a1', athlete_id: 'at1', client_analysis_id: 'c1', status: 'draft', athlete_feedback: null }

function fake(result) {
  const calls = []
  const query = { eq(k, v) { calls.push(['eq', k, v]); return query }, is(k, v) { calls.push(['is', k, v]); return query },
    filter(k, op, v) { calls.push(['filter', k, v]); return query }, select() { return query },
    single: async () => result(calls.update) }
  return { calls, from: () => ({ update(payload) { calls.update = payload; calls.push(['update', payload]); return query } }) }
}
function setup(supabase, over = {}) {
  const log = { updating: [], error: [], flash: [], review: null, dirty: null }
  const handler = createSendReplyHandler({ selectedAthlete: { id: 'at1' }, videoAnalysisUpdatingId: null, supabase,
    setVideoAnalysisUpdatingId: id => log.updating.push(id), setVideoAnalysisReviewError: e => log.error.push(e),
    setVideoAnalysisReview: fn => { log.review = fn(analysis) }, setVideoAnalyses: () => {},
    setVideoAnalysisFeedbackDraft: () => {}, setVideoAnalysisFeedbackDirty: v => { log.dirty = v }, setVideoAnalysisCloseWarning: () => {},
    fetchVideoCoachHistory: async () => {}, fetchVideoReviewQueue: async () => {}, showFlash: (m, t) => log.flash.push([m, t]),
    videoCoachFeedbackDraft, ...over })
  return { handler, log }
}

test('svar uden fokus og cue gemmes og deles i eet opdatering', async () => {
  const supabase = fake(update => ({ data: { id: 'a1', athlete_id: 'at1', client_analysis_id: 'c1', status: 'shared', athlete_feedback: update.athlete_feedback }, error: null }))
  const { handler, log } = setup(supabase)
  assert.equal(await handler(analysis, '  Flot dybde. Hold stangen tæt.  '), true)
  const updates = supabase.calls.filter(c => c[0] === 'update')
  assert.equal(updates.length, 1)
  assert.equal(updates[0][1].status, 'shared')
  assert.deepEqual(updates[0][1].athlete_feedback.reply, [{ text: 'Flot dybde. Hold stangen tæt.', evidence_refs: ['coach_review'] }])
  assert.equal(log.review.status, 'shared')
  assert.deepEqual(log.flash, [['Svar sendt til atleten', 'success']])
  assert.equal(log.updating.at(-1), null)
})

test('eksisterende works/focus/next_set bevares, og tomt eller for langt svar afvises', () => {
  const existing = { works: [{ text: 'a' }], focus: [{ text: 'b' }], next_set: [{ text: 'c' }] }
  assert.deepEqual(Object.keys(videoReplyPayload(existing, 'hej')).sort(), ['focus', 'next_set', 'reply', 'works'])
  assert.throws(() => videoReplyPayload(null, '   '), /Skriv et svar/)
  assert.throws(() => videoReplyPayload(null, 'x'.repeat(601)), /højst være 600/)
  assert.equal(videoReplyText({ reply: [{ text: 'hej' }] }), 'hej')
})

test('fejl fra databasen deler intet og bevarer teksten', async () => {
  const { handler, log } = setup(fake(() => ({ data: null, error: new Error('nej') })))
  assert.equal(await handler(analysis, 'hej'), false)
  assert.equal(log.error.at(-1), 'nej')
  assert.equal(log.flash.at(-1)[1], 'error')
})

test('kun kladde eller godkendt, kun egen atlet og ingen dobbeltsend', async () => {
  const supabase = fake(() => ({ data: null, error: null }))
  const { handler } = setup(supabase)
  assert.equal(await handler({ ...analysis, status: 'shared' }, 'hej'), false)
  assert.equal(await handler({ ...analysis, athlete_id: 'andre' }, 'hej'), false)
  assert.equal(supabase.calls.length, 0)
})

test('atleten ser svaret i samtalen, også uden andre afsnit', () => {
  const row = { status: 'shared', athlete_feedback: { reply: [{ text: 'Flot sæt.' }] } }
  assert.equal(feedbackText(row, 'athlete'), 'Flot sæt.')
  const med = { status: 'shared', athlete_feedback: { reply: [{ text: 'Flot sæt.' }], focus: [{ text: 'Brystet op' }] } }
  assert.equal(feedbackText(med, 'athlete'), 'Svar:\nFlot sæt.\nFokus:\nBrystet op')
})

test('kilden: coach har felt og knap, atleten har kort og svar fra coach', () => {
  const modal = readFileSync(new URL('./VideoReviewModal.jsx', import.meta.url), 'utf8')
  assert.doesNotMatch(modal, /VideoSvarSkrift/)
  const felt = modal
  assert.match(felt, /Svar til atleten/); assert.match(felt, /Send til atleten/)
  const atlet = readFileSync(new URL('../athlete/beskederOgVaegt.jsx', import.meta.url), 'utf8')
  assert.match(atlet, /Svar fra din coach/)
})
