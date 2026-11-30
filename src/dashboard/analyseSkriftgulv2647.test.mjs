// ORDRE 2647: ingen tekst under 11 px (0,6875 rem) i coachens Analyse-fane (AnalyseTab.jsx).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const kilde = readFileSync(new URL('./AnalyseTab.jsx', import.meta.url), 'utf8')

test('AnalyseTab.jsx har ingen fontSize under 0,6875 rem', () => {
  const for_smaa = [...kilde.matchAll(/fontSize:\s*'(\d*\.?\d+)rem'/g)].filter(m => parseFloat(m[1]) < 0.6875).map(m => m[0])
  assert.deepEqual(for_smaa, [])
})

test('AnalyseTab.jsx har ingen fontSize i px under 11', () => {
  const for_smaa = [...kilde.matchAll(/fontSize:\s*'?(\d+(?:\.\d+)?)px'?/g)].filter(m => parseFloat(m[1]) < 11).map(m => m[0])
  assert.deepEqual(for_smaa, [])
})

test('SVG-etiketterne i aktivitetskortet er hævet over 11 px ved skalering', () => {
  // viewBox-bredden er 420; 14 enheder giver mindst 11 px op til et kort paa 535 px.
  const attr = [...kilde.matchAll(/fontSize="(\d+(?:\.\d+)?)"/g)].map(m => parseFloat(m[1]))
  assert.ok(attr.length >= 2)
  assert.ok(attr.every(v => v >= 14), JSON.stringify(attr))
})
