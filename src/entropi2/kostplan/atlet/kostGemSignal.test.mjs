import test from 'node:test'
import assert from 'node:assert/strict'
import { markerKostGem, harNyKostGem, bestilPlanMaaltid, tagPlanBestilling } from './kostGemSignal.mjs'

test('2411: kun samme atlet og dag, og kun i et minut efter gem', () => {
  assert.equal(harNyKostGem('a', '2026-11-30', 1000), false)
  markerKostGem('a', '2026-11-30', 1000)
  assert.equal(harNyKostGem('a', '2026-11-30', 1500), true)
  assert.equal(harNyKostGem('b', '2026-11-30', 1500), false)
  assert.equal(harNyKostGem('a', '2026-12-01', 1500), false)
  assert.equal(harNyKostGem('a', '2026-11-30', 1000 + 60000), false)
})

test('3178: Hjems bestilling af et planmåltid gælder kun samme atlet og dag, i 30 sekunder og kun én gang', () => {
  assert.equal(tagPlanBestilling('a', '2026-12-07', 1000), null)
  bestilPlanMaaltid('a', '2026-12-07', ' Frokost ', 1000)
  assert.equal(tagPlanBestilling('b', '2026-12-07', 1500), null)
  assert.equal(tagPlanBestilling('a', '2026-12-08', 1500), null)
  assert.equal(tagPlanBestilling('a', '2026-12-07', 1500), 'Frokost')
  assert.equal(tagPlanBestilling('a', '2026-12-07', 1600), null)
  bestilPlanMaaltid('a', '2026-12-07', 'Frokost', 1000)
  assert.equal(tagPlanBestilling('a', '2026-12-07', 1000 + 30000), null)
})
