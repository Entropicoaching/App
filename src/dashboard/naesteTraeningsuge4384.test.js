// Ordre 4384: coachens Program tilbyder næste træningsuge fra mandagen efter i dag. Kun syntetiske uger.
import test from 'node:test'
import assert from 'node:assert/strict'
import { naesteTraeningsugeValg } from './naesteTraeningsuge.js'

const uge = (start, nr, oev = 1) => ({ id: `w${nr}`, week_number: nr, start_date: start, sessions: [{ exercises: Array.from({ length: oev }, (_, i) => ({ id: i })) }] })
const TORSDAG = '2026-12-17'

test('4384: torsdag med uge 14. dec. og ingen næste uge tilbyder uge 3 fra mandag 21. dec. som kopi af uge 2', () => {
  const v = naesteTraeningsugeValg([uge('2026-12-07', 1), uge('2026-12-14', 2)], TORSDAG)
  assert.equal(v.start, '2026-12-21'); assert.equal(v.nr, 3); assert.equal(v.kilde.id, 'w2')
  assert.equal(v.knap, 'Lav uge 3 som kopi af uge 2')
  assert.equal(v.tekst, 'Man. 21. dec. til søn. 27. dec. har ingen uge endnu.')
})
test('4384: en uge, der når næste mandag, giver intet tilbud (også en tom ny uge)', () => {
  assert.equal(naesteTraeningsugeValg([uge('2026-12-14', 1), uge('2026-12-21', 2)], TORSDAG), null)
  assert.equal(naesteTraeningsugeValg([uge('2026-12-14', 1), uge('2026-12-21', 2, 0)], TORSDAG), null)
})
test('4384: udløbet program giver mandagen efter i dag, ikke ugen efter den sidste', () => {
  assert.equal(naesteTraeningsugeValg([uge('2026-11-30', 1)], TORSDAG).start, '2026-12-21')
  // Mandag uden uge: ugen starter i dag. Mandag med uge i gang: næste mandag.
  assert.equal(naesteTraeningsugeValg([uge('2026-12-07', 1)], '2026-12-14').start, '2026-12-14')
  assert.equal(naesteTraeningsugeValg([uge('2026-12-14', 1)], '2026-12-14').start, '2026-12-21')
  assert.equal(naesteTraeningsugeValg([uge('2026-12-14', 1)], '2026-12-20').start, '2026-12-21')
})
test('4384: kilden er den seneste uge med øvelser; uden øvelser, uden dato eller uden uger intet tilbud', () => {
  assert.equal(naesteTraeningsugeValg([uge('2026-12-07', 1), uge('2026-12-14', 2, 0)], TORSDAG).kilde.id, 'w1')
  assert.equal(naesteTraeningsugeValg([uge('2026-12-14', 1, 0)], TORSDAG), null)
  assert.equal(naesteTraeningsugeValg([uge('2026-12-14', 1), { ...uge(null, 2), start_date: null }], TORSDAG), null)
  assert.equal(naesteTraeningsugeValg([], TORSDAG), null)
  assert.equal(naesteTraeningsugeValg([uge('2026-12-14', 1)], null), null)
})
