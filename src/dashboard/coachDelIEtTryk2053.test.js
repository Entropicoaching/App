// ORDRE 2053: coachen kan gemme, godkende og dele et svar i ét tryk (var tre: Gem feedback, Godkend, Del).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = name => readFileSync(new URL(name, import.meta.url), 'utf8').replace(/\r\n/g, '\n')

test('Handleren gem, godkend og del er tændt på coachens side', () => {
  assert.match(read('./videoReviewHandlinger.js'), /createSaveApproveShareHandler\(\{\s*enabled: true,/)
})

test('Én knap Send til atleten deler felter og svar i ét kald (ordre 3922)', () => {
  const source = read('./VideoReviewModal.jsx')
  // Ordre 4392: Send og Gem og næste deler sendToAthlete; Send fører tilbage, Gem og næste går videre.
  assert.ok(source.includes("onClick={() => sendToAthlete(false)}"))
  assert.ok(source.includes('saveApproveShareVideoAnalysis(analysis)'))
  for (const gammel of ['Gem, godkend og del feedback', "'Send svar'"]) assert.ok(!source.includes(gammel), gammel)
  // Ordre 3991: Gem og næste er tilbage som knap, men kun bag gemOgNaesteSynlig og med samme sendToAthlete.
  assert.match(source, /gemOgNaesteSynlig && <button[^>]*onClick=\{\(\) => sendToAthlete\(true\)\}[^>]*>Gem og næste<\/button>/)
  assert.ok(!source.includes('DEFAULT_VIDEOCOACH_FORENKL4'))
})
