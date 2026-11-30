import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// Ordre 2648: ingen tekst i coachens Kalender under 11 px (0,6875 rem ved rodstørrelse 16).
const kilde = readFileSync(new URL('./KalenderView.jsx', import.meta.url), 'utf8')
const GULV_REM = 0.6875

test('KalenderView har ingen fontSize under 0,6875 rem', () => {
  const fund = []
  for (const m of kilde.matchAll(/fontSize:\s*(?:modern \? \d+ : )?'([\d.]+)(rem|px|em)'/g)) {
    const rem = m[2] === 'px' ? parseFloat(m[1]) / 16 : parseFloat(m[1])
    if (rem < GULV_REM) fund.push(m[0])
  }
  assert.deepEqual(fund, [])
})

test('KalenderView har ingen talværdi i fontSize under 11 px', () => {
  const fund = [...kilde.matchAll(/fontSize:\s*(?:modern \? )?(\d+)\b(?!\s*[.'])/g)].filter(m => Number(m[1]) < 11).map(m => m[0])
  assert.deepEqual(fund, [])
})
