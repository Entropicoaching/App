// Ordre 2890: atletens Beskeder åbner ved nyeste besked med svarfeltet fri af den faste bundmenu.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

test('atletens samtale beder om rulning til svarfeltet, ligesom coachens', async () => {
  const src = await readFile(new URL('./ConversationEntry.mjs', import.meta.url), 'utf8')
  assert.match(src, /role === 'athlete' && validId\(athleteId\)\) bedOmSvarfeltRul\(athleteId\)/)
  assert.match(src, /role !== 'coach' && role !== 'athlete'/)
})

test('svarfeltet standser over bundmenuen (57 px plus safe-area) ved rulning', async () => {
  const src = await readFile(new URL('./ConversationView.mjs', import.meta.url), 'utf8')
  assert.match(src, /compose\.style\.scrollMarginBottom = 'calc\(72px \+ env\(safe-area-inset-bottom, 0px\)\)'/)
})
