// Ordre 4287: sideskift (CoachScreen afmonteres) rører ikke ikonets tal; skift af coach og log ud gør.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { udgivIndbakkeTal, senesteIndbakkeTal, nulstilIndbakkeTal } from './indbakkeTal.mjs'
import { rydVedLogUd } from '../u8/logUdRyd.mjs'

const kilde = readFileSync(new URL('./CoachScreen.mjs', import.meta.url), 'utf8')

test('4287 a: CoachScreen nulstiller ikke ved unmount (ingen cleanup-funktion med nulstilIndbakkeTal)', () => {
  assert.doesNotMatch(kilde, /=> \(\) => nulstilIndbakkeTal\(\)/)
  assert.match(kilde, /talCoachId !== id\) nulstilIndbakkeTal\(\)/)
})

test('4287 b: sideskift giver ingen clear-kald, log ud giver ét', async () => {
  const kald = []
  const nav = { setAppBadge: async n => { kald.push(n) }, clearAppBadge: async () => { kald.push('clear') } }
  nulstilIndbakkeTal(nav)
  kald.length = 0
  udgivIndbakkeTal(1, null)
  assert.equal(senesteIndbakkeTal(), 1)
  assert.deepEqual(kald, [])
  assert.equal(await rydVedLogUd({ navigator: nav }), 0)
  assert.equal(kald.filter(k => k === 'clear' || k === 0).length, 1)
  nulstilIndbakkeTal(nav)
})
