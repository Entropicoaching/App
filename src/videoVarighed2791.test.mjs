// ORDRE 2791: en kamerarulle-fil uden varighed (Infinity) må aldrig blive til 1000 ms.
import test from 'node:test'
import assert from 'node:assert/strict'
import { tjekOptagelse, varighedMsFraSek } from './videoCoachvideo.mjs'

test('ordre 2791: ukendt varighed giver null, ikke 1000', () => {
  assert.equal(varighedMsFraSek(Infinity), null)
  assert.equal(varighedMsFraSek(NaN), null)
  assert.equal(varighedMsFraSek(0), null)
  assert.equal(varighedMsFraSek(undefined), null)
})

test('ordre 2791: målt varighed afrundes til millisekunder', () => {
  assert.equal(varighedMsFraSek(5.7344), 5734)
  assert.equal(varighedMsFraSek(12), 12000)
})

test('ordre 2791: tjekOptagelse afviser Infinity og NaN med dansk tekst', () => {
  for (const ms of [Infinity, NaN]) {
    const t = tjekOptagelse({ bytes: 1e6, durationMs: ms })
    assert.equal(t.ok, false)
    assert.match(t.fejl, /længde/)
  }
  assert.equal(tjekOptagelse({ bytes: 1e6, durationMs: 5000 }).ok, true)
})
