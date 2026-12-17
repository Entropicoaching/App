import test from 'node:test'
import assert from 'node:assert/strict'
import { coachSvarPaaVideo, kanSvarePaaVideo } from './pasVideo4365.mjs'

test('4371: coachens svar læses kun fra coachens egne ord i reply', () => {
  assert.equal(coachSvarPaaVideo({ athlete_feedback: { reply: [{ text: ' Hold kg. ', evidence_refs: ['coach_review'] }] } }), 'Hold kg.')
  assert.equal(coachSvarPaaVideo({ athlete_feedback: { reply: [{ text: 'Automatisk', evidence_refs: ['bar_path'] }] } }), '')
  assert.equal(coachSvarPaaVideo({ athlete_feedback: null }), '')
  assert.equal(coachSvarPaaVideo(null), '')
})

test('4371: svarknappen står kun ved en ubesvaret kladde eller godkendt video', () => {
  assert.equal(kanSvarePaaVideo({ status: 'draft', athlete_feedback: null }), true)
  assert.equal(kanSvarePaaVideo({ status: 'coach_approved', athlete_feedback: { focus: [] } }), true)
  assert.equal(kanSvarePaaVideo({ status: 'shared', athlete_feedback: null }), false)
  assert.equal(kanSvarePaaVideo({ status: 'draft', athlete_feedback: { reply: [{ text: 'Ja', evidence_refs: ['coach_review'] }] } }), false)
})
