import test from 'node:test'
import assert from 'node:assert/strict'
import { manglerLinje } from './kostIDagModel.mjs'

// 3967 (rapport G, fund 2 og 4): hele tal i "mangler". 4238: den gamle dagsliste (Tilbage i dag, Vis dagens plan) er væk.
const snap = (kcal, protein, targets = { kcal: 2623.9 + kcal, protein: 159.6 + protein }) =>
  ({ loaded: true, date: '2026-12-13', logs: [], totals: { kcal, protein }, targets })

test('3967 mangler-linjen viser hele tal, regnet uafrundet', () => {
  assert.equal(manglerLinje(snap(0, 0)), '2.624 kcal og 160 g protein mangler.')
  assert.equal(manglerLinje(snap(0, 0, { kcal: 2000, protein: 176.4 })), '2.000 kcal og 176 g protein mangler.')
  assert.doesNotMatch(manglerLinje(snap(10.04, 3.3)), /,/)
})

test('3967/4001 nået afgøres på de hele tal, statuslinjen viser; en rest under 0,5 er nået', () => {
  assert.match(manglerLinje(snap(2000, 176, { kcal: 2000, protein: 176.4 })), /nået/)
  assert.equal(manglerLinje(snap(2000, 175.4, { kcal: 2000, protein: 176.4 })), '1 g protein mangler.')
  assert.match(manglerLinje(snap(2000, 176.4, { kcal: 2000, protein: 176.4 })), /nået/)
})
