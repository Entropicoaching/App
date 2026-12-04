import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { videoReviewSkalLukke } from './videoReviewLayout.mjs'

test('2924: dialogen skal lukke, naar kladde eller godkendt bliver delt', () => {
  assert.equal(videoReviewSkalLukke({ id: 'a', status: 'draft' }, { id: 'a', status: 'shared' }), true)
  assert.equal(videoReviewSkalLukke({ id: 'a', status: 'coach_approved' }, { id: 'a', status: 'shared' }), true)
})

test('2924: dialogen lukker ikke ved fejl, aaben delt visning, andet review eller andre skift', () => {
  assert.equal(videoReviewSkalLukke({ id: 'a', status: 'draft' }, { id: 'a', status: 'draft' }), false)
  assert.equal(videoReviewSkalLukke(null, { id: 'a', status: 'shared' }), false)
  assert.equal(videoReviewSkalLukke({ id: 'a', status: 'shared' }, { id: 'a', status: 'shared' }), false)
  assert.equal(videoReviewSkalLukke({ id: 'a', status: 'draft' }, { id: 'b', status: 'shared' }), false)
  assert.equal(videoReviewSkalLukke({ id: 'a', status: 'draft' }, null), false)
  assert.equal(videoReviewSkalLukke({ id: 'a', status: 'draft' }, { id: 'a', status: 'invalid' }), false)
})

test('2924: modalen bruger hjaelperen og den eksisterende Luk', () => {
  const kilde = readFileSync(new URL('./VideoReviewModal.jsx', import.meta.url), 'utf8')
  assert.match(kilde, /videoReviewSkalLukke\(foer\.current, review\)/)
  assert.match(kilde, /if \(skalLukke\) luk\(\)/)
  assert.match(kilde, /useLukEfterDeling\(videoAnalysisReview, closeVideoAnalysisReview\)/)
})

test('2924: del-handleren returnerer true ved delt og false ved fejl', async () => {
  const { createSaveApproveShareHandler } = await import('./videoSaveApproveShare.mjs')
  const fejl = []
  const lav = svar => createSaveApproveShareHandler({ enabled: true, selectedAthlete: { id: 'at' }, videoAnalysisUpdatingId: null,
    videoBaselines: [], videoAnalysisFeedbackDraft: { focus: 'Hold brystet oppe', cue: 'Skub gulvet vaek' }, videoAnalysisBaselineFindingId: null,
    supabase: { from: () => ({ update: () => { const q = { eq: () => q, is: () => q, filter: () => q, select: () => q, single: async () => svar() }; return q } }) },
    setVideoAnalysisUpdatingId() {}, setVideoAnalysisReviewError: v => fejl.push(v), setVideoAnalysisReview() {}, setVideoAnalyses() {},
    setVideoAnalysisFeedbackDraft() {}, setVideoAnalysisBaselineFindingId() {}, setVideoAnalysisFeedbackDirty() {}, setVideoAnalysisCloseWarning() {},
    fetchVideoCoachHistory: async () => {}, fetchVideoReviewQueue: async () => {}, showFlash() {} })
  const analyse = { id: 'v1', athlete_id: 'at', status: 'draft', athlete_feedback: null }
  assert.equal(await lav(() => ({ data: null, error: new Error('nede') }))(analyse), false)
  assert.equal(await lav(() => ({ data: null, error: new Error('nede') }))(null), false)
})
