import { test } from 'node:test'
import assert from 'node:assert/strict'
import { erGuideHuskt, guideGennemfoert, huskGuide } from './guideHuskLokalt.mjs'

function lager() {
  const m = new Map()
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }
}

test('ny bruger paa samme enhed ser stadig guiden', () => {
  const s = lager()
  huskGuide('bruger-a', s)
  assert.equal(guideGennemfoert({ id: 1 }, 'bruger-a', s), true)
  assert.equal(guideGennemfoert({ id: 2 }, 'bruger-b', s), false)
})

test('RPC fejler: lokalt flag lukker guiden selv uden serverfelt', () => {
  const s = lager()
  assert.equal(guideGennemfoert({ id: 1, onboarding_completed_at: null }, 'u1', s), false)
  huskGuide('u1', s)
  assert.equal(guideGennemfoert({ id: 1, onboarding_completed_at: null }, 'u1', s), true)
  assert.equal(guideGennemfoert({ id: 1 }, 'u1', s), true)
})

test('RPC lykkes: serverens felt vinder, ogsaa uden lokalt flag', () => {
  const s = lager()
  assert.equal(guideGennemfoert({ id: 1, onboarding_completed_at: '2026-11-30T10:00:00Z' }, 'u1', s), true)
  assert.equal(erGuideHuskt('u1', s), false)
})

test('ugyldigt bruger-id eller manglende lager gemmer og laeser intet', () => {
  assert.equal(huskGuide('', lager()), false)
  assert.equal(huskGuide(null, lager()), false)
  assert.equal(huskGuide('u1', null), false)
  assert.equal(erGuideHuskt('u1', null), false)
  assert.equal(erGuideHuskt('u1', { getItem() { throw new Error('x') } }), false)
})
