import test from 'node:test'
import assert from 'node:assert/strict'
import { noteSharedVideos, noteReadVideos, videoFeedbackText, videoFocusForExercise, homeVideoAnswer } from './ulaestBesked.mjs'

// Ordre 2807: coachens rene skriftlige svar (kun reply) læses på Hjem, i kvitteringen og som fokus ved stangen.
const id = 'synthetic-a2807', now = Date.parse('2026-12-02T12:00:00Z')
const row = (rid, feedback, shared_at = '2026-12-01T10:00:00Z') => ({ id: rid, athlete_id: id, lift: 'squat', shared_at, athlete_feedback: feedback })

test('videoFeedbackText: rent reply giver tekst, ellers vinder focus, next_set og works over reply', () => {
  assert.equal(videoFeedbackText({ athlete_feedback: { reply: [{ text: ' Knaeene ud i bunden ' }] } }), 'Knaeene ud i bunden')
  assert.equal(videoFeedbackText({ athlete_feedback: { reply: [{ text: 'Svar' }], focus: [{ text: 'Fokus' }] } }), 'Fokus')
  assert.equal(videoFeedbackText({ athlete_feedback: { reply: [{ text: 'Svar' }], works: [{ text: 'Virker' }] } }), 'Virker')
  assert.equal(videoFeedbackText({ athlete_feedback: { reply: [{ text: '  ' }] } }), '')
  assert.equal(videoFeedbackText({ athlete_feedback: { reply: 'tekst' } }), '')
})

test('Hjem: ulæst video med kun reply giver svaret', () => {
  noteSharedVideos(id, [row('v1', { reply: [{ text: 'Knaeene ud i bunden' }] })])
  noteReadVideos(id, [])
  const answer = homeVideoAnswer([], id)
  assert.equal(answer?.text, 'Knaeene ud i bunden')
})

test('fokus ved stangen: rent reply bruges, focus vinder over reply', () => {
  noteSharedVideos(id, [row('v1', { reply: [{ text: 'Knaeene ud i bunden' }] })])
  assert.equal(videoFocusForExercise(id, 'Squat', now), 'Knaeene ud i bunden')
  noteSharedVideos(id, [row('v1', { reply: [{ text: 'Svar' }], focus: [{ text: 'Fokus' }] })])
  assert.equal(videoFocusForExercise(id, 'Squat', now), 'Fokus')
  noteSharedVideos(id, [row('v1', { reply: [{ text: '' }] })])
  assert.equal(videoFocusForExercise(id, 'Squat', now), null)
})
