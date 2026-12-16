// Ordre 4328: coachens feedback på et pas læses tilbage med dato og titel; Hjem finder ugen med passet.
import test from 'node:test'
import assert from 'node:assert/strict'
import { pasFeedbackIndhold, laesPasFeedback, pasFeedbackPaaHjem, pasFeedbackUge } from './pasFeedback4328.mjs'

test('titler med ·, — og ": " læses tilbage uændret', () => {
  for (const titel of ['Dag 1 · Squat', 'Dag 2 — Bænk', 'Uge 3: Tung dag']) {
    const content = pasFeedbackIndhold({ dato: '2026-12-15', titel, tekst: 'Godt pas: hold kg.' })
    assert.deepEqual(laesPasFeedback(content), { dato: '2026-12-15', datoTekst: '15. dec 2026', titel, tekst: 'Godt pas: hold kg.' })
  }
})

test('tom tekst eller dato giver ingen besked, og almindelige beskeder er ikke feedback', () => {
  assert.equal(pasFeedbackIndhold({ dato: '2026-12-15', titel: 'Dag 1', tekst: '  ' }), null)
  assert.equal(pasFeedbackIndhold({ dato: '', titel: 'Dag 1', tekst: 'x' }), null)
  assert.equal(laesPasFeedback('Godt arbejde i dag'), null)
})

test('Hjem viser kun den nyeste ulæste feedback til atleten selv', () => {
  const c = (id, dato, read_at, athlete_id = 'a') => ({ id, athlete_id, sender_role: 'coach', read_at, created_at: `${dato}T10:00:00Z`,
    content: pasFeedbackIndhold({ dato, titel: 'Dag 1', tekst: id }) })
  const rows = [c('gammel', '2026-12-10', null), c('ny', '2026-12-15', null), c('laest', '2026-12-16', '2026-12-16T11:00:00Z'), c('anden', '2026-12-16', null, 'b')]
  assert.equal(pasFeedbackPaaHjem(rows, 'a').id, 'ny')
  assert.equal(pasFeedbackPaaHjem(rows, 'a', new Set(['ny'])).id, 'gammel')
})

test('ugen findes ud fra datoen, når titlen går igen hver uge', () => {
  const weeks = [{ id: 1, start_date: '2026-12-07', sessions: [{ title: 'Dag 1' }] }, { id: 2, start_date: '2026-12-14', sessions: [{ title: 'Dag 1' }] }]
  assert.equal(pasFeedbackUge(weeks, { dato: '2026-12-15', titel: 'Dag 1' }), 2)
  assert.equal(pasFeedbackUge(weeks, { dato: '2026-12-01', titel: 'Dag 1' }), null)
})
