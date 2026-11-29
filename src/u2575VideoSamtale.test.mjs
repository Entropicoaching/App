import test from 'node:test'
import assert from 'node:assert/strict'
import { feedbackText } from './entropi2/conversation/conversationModel.mjs'

const draft = { status: 'draft', source_mode: 'athlete_submission', created_at: '2026-11-11T10:04:00Z', session_context: { athlete_note: 'Tung i bunden' } }
test('ordre 2575: coachen ser en coachtekst, atleten sin kvittering', () => {
  assert.equal(feedbackText(draft, 'coach'), 'Atletens klip kl. 11.04 · venter på dit svar\nTung i bunden')
  assert.equal(feedbackText({ ...draft, created_at: null }, 'coach').split('\n')[0], 'Atletens klip · venter på dit svar')
  assert.equal(feedbackText(draft, 'athlete'), 'Sendt til Marc ✓ kl. 11.04 · afventer feedback\nTung i bunden')
  assert.equal(feedbackText(draft), feedbackText(draft, 'athlete'))
})
test('ordre 2575: flere afsnit får overskrifter, ét afsnit er uændret', () => {
  const item = text => [{ text }]
  const shared = feedback => ({ status: 'shared', athlete_feedback: feedback })
  assert.equal(feedbackText(shared({ works: item('A'), next_set: item('C') })), 'Det virker:\nA\nNæste gang:\nC')
  assert.equal(feedbackText(shared({ works: item('A'), focus: [{ text: 'B1' }, { text: 'B2' }], next_set: item('C') })),
    'Det virker:\nA\nFokus:\nB1\nB2\nNæste gang:\nC')
  assert.equal(feedbackText(shared({ focus: [{ text: 'B1' }, { text: 'B2' }] })), 'B1\nB2')
  assert.equal(feedbackText(shared({})), 'Videofeedback uden tekst.')
})
