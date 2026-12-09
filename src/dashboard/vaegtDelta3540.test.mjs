// Ordre 3540: AI-rapporten viser aldrig "-0.0kg". Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { vaegtDelta, vaegtDeltaTekst } from './vaegtDelta.mjs'

test('afrundet nul vises som 0.0 uden fortegn', () => {
  assert.equal(vaegtDeltaTekst(vaegtDelta(80, 79.96)), '0.0kg')
  assert.equal(vaegtDeltaTekst(vaegtDelta(80, 80.04)), '0.0kg')
  assert.equal(vaegtDeltaTekst(vaegtDelta(80, 80)), '0.0kg')
})
test('rigtige ændringer er uændrede', () => {
  assert.equal(vaegtDeltaTekst(vaegtDelta(80, 81.5)), '+1.5kg')
  assert.equal(vaegtDeltaTekst(vaegtDelta(80, 78.4)), '-1.6kg')
  assert.equal(vaegtDelta(null, 80), null)
  assert.equal(vaegtDeltaTekst(null), null)
})
test('aiRapport.js bruger hjælperen', () => {
  const kilde = readFileSync(new URL('./aiRapport.js', import.meta.url), 'utf8')
  assert.match(kilde, /vaegtDelta\(weightStart, weightEnd\)/)
  assert.match(kilde, /vaegtDeltaTekst\(weightDelta\)/)
  assert.doesNotMatch(kilde, /\.toFixed\(1\) : null\r?\n.*weightDelta/)
})
