import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// Ordre 2646: coachens videogennemgang har ingen skriftstørrelse under 11 px (0,6875 rem ved rod 16 px).
test('VideoReviewModal har ingen fontSize under 0,6875 rem', () => {
  const kilde = readFileSync(new URL('./VideoReviewModal.jsx', import.meta.url), 'utf8')
  const fund = [...kilde.matchAll(/fontSize:\s*'(\d*\.?\d+)(rem|px)'/g)]
    .filter(([, tal, enhed]) => (enhed === 'rem' ? Number(tal) * 16 : Number(tal)) < 11)
    .map(([hele]) => hele)
  assert.deepEqual(fund, [])
})
