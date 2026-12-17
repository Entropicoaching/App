// Ordre 4335: atletens svar på coachens feedback hører til det rigtige pas, også når titlen har ": " eller "): ".
import test from 'node:test'
import assert from 'node:assert/strict'
import { feedbackSvarIndhold, feedbackSvarTilPas } from './feedbackSvar4335.mjs'
import { laesPasFeedback } from './pasFeedback4328.mjs'

const svar = (id, dato, titel, tekst, extra = {}) => ({ id, athlete_id: 'a', sender_role: 'athlete', created_at: `${dato}T12:00:00Z`,
  content: feedbackSvarIndhold({ dato, titel, tekst }), ...extra })

test('svaret har passets dato og titel og er ikke selv feedback fra coachen', () => {
  const content = feedbackSvarIndhold({ dato: '2026-12-15', titel: 'Dag 1 — Squat', tekst: '  Tak, det gør jeg.  ' })
  assert.equal(content, 'Svar på feedback til passet 15. dec 2026 (Dag 1 — Squat): Tak, det gør jeg.')
  assert.equal(laesPasFeedback(content), null)
  assert.equal(feedbackSvarIndhold({ dato: '2026-12-15', titel: 'Dag 1', tekst: ' ' }), null)
  assert.equal(feedbackSvarIndhold({ dato: '', titel: 'Dag 1', tekst: 'x' }), null)
})

test('svaret hører til det rigtige pas, også med ": " og "): " i titlen', () => {
  const rows = [
    svar('a1', '2026-12-15', 'Uge 3: Tung dag', 'Svar til tung dag'),
    svar('a2', '2026-12-15', 'Uge 3', 'Svar til uge 3'),
    svar('a3', '2026-12-15', 'Dag (A): Squat', 'Svar med parentes'),
    svar('a4', '2026-12-08', 'Uge 3: Tung dag', 'Svar til ugen før'),
  ]
  assert.deepEqual(feedbackSvarTilPas(rows, 'a', '2026-12-15', 'Uge 3: Tung dag').map(r => r.tekst), ['Svar til tung dag'])
  assert.deepEqual(feedbackSvarTilPas(rows, 'a', '2026-12-15', 'Uge 3').map(r => r.tekst), ['Svar til uge 3'])
  assert.deepEqual(feedbackSvarTilPas(rows, 'a', '2026-12-15', 'Dag (A): Squat').map(r => r.tekst), ['Svar med parentes'])
  assert.deepEqual(feedbackSvarTilPas(rows, 'a', '2026-12-15', 'Dag (A)').map(r => r.tekst), [])
  assert.deepEqual(feedbackSvarTilPas(rows, 'a', '2026-12-08', 'Uge 3: Tung dag').map(r => r.tekst), ['Svar til ugen før'])
})

test('kun atletens egne svar tæller, ældste først', () => {
  const rows = [
    svar('sen', '2026-12-16', 'Dag 1', 'Andet svar', { created_at: '2026-12-16T15:00:00Z' }),
    svar('tid', '2026-12-16', 'Dag 1', 'Første svar', { created_at: '2026-12-16T09:00:00Z' }),
    svar('coach', '2026-12-16', 'Dag 1', 'Fra coachen', { sender_role: 'coach' }),
    svar('anden', '2026-12-16', 'Dag 1', 'Anden atlet', { athlete_id: 'b' }),
  ]
  assert.deepEqual(feedbackSvarTilPas(rows, 'a', '2026-12-16', 'Dag 1').map(r => r.id), ['tid', 'sen'])
})
