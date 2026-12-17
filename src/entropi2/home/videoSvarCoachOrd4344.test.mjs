// Ordre 4344: atletens videocoach lægger sine egne tekster i athlete_feedback (works, focus, next_set med evidence_refs metrics),
// og coachens svar fra Indbakke lægges i reply (coach_review). Hjem skal vise coachens ord, ikke analysens.
import test from 'node:test'
import assert from 'node:assert/strict'
import { videoFeedbackText } from './ulaestBesked.mjs'

const analyse = {
  works: [{ text: 'Stangen holder sig tæt', evidence_refs: ['metrics'] }],
  focus: [{ text: 'Gør banen mere direkte', evidence_refs: ['metrics'] }],
  next_set: [{ text: 'Samme tempo', evidence_refs: ['coach_feedback_model'] }],
}

test('coachens skrevne svar vinder over videocoachens egne tekster', () => {
  const fb = { ...analyse, reply: [{ text: ' Hold brystet oppe ', evidence_refs: ['coach_review'] }] }
  assert.equal(videoFeedbackText({ athlete_feedback: fb }), 'Hold brystet oppe')
})

test('coachens rettede fokus vinder stadig over svaret (2808)', () => {
  const fb = { ...analyse, focus: [{ text: 'Knæene ud', evidence_refs: ['coach_review'] }], reply: [{ text: 'Svar', evidence_refs: ['coach_review'] }] }
  assert.equal(videoFeedbackText({ athlete_feedback: fb }), 'Knæene ud')
})

test('uden coachens ord står analysens tekst som før, og felter uden evidens følger den gamle rækkefølge', () => {
  assert.equal(videoFeedbackText({ athlete_feedback: analyse }), 'Gør banen mere direkte')
  assert.equal(videoFeedbackText({ athlete_feedback: { reply: [{ text: 'Svar' }], focus: [{ text: 'Fokus' }] } }), 'Fokus')
})
