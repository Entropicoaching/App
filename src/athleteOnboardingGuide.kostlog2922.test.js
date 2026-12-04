// Ordre 2922: guidens første side viser kun Kostlog, når atleten har en Kost-fane (samme regel som AthleteView: kostSynlig).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { kostSynlig } from './athlete/kostValg.mjs'
import { ATHLETE_ONBOARDING_GUIDE_STEPS as steps } from './athleteOnboardingGuide.js'

const jsx = readFileSync(new URL('./athlete/OnboardingGuide.jsx', import.meta.url), 'utf8')

test('guiden bruger kostValgs kostSynlig og ingen egen kopi af reglen', () => {
  assert.match(jsx, /import \{ kostSynlig \} from '\.\/kostValg\.mjs'/)
  assert.match(jsx, /label !== 'Kostlog' \|\| kostSynlig\(athlete\)/)
  assert.doesNotMatch(jsx, /kostPakke/)
})

test('Kostlog vises uden kostplan skjult og med kostplan eller ukendt pakke som før', () => {
  const syntetisk = { id: 'syn-1', name: 'Test Atlet' }
  assert.equal(kostSynlig({ ...syntetisk, kostPakke: false }), false)
  assert.equal(kostSynlig({ ...syntetisk, kostPakke: true }), true)
  assert.equal(kostSynlig(syntetisk), true)
})

test('sidste side siger, at vægt og dagsform kan startes på Hjem, og at passet kommer fra coachen', () => {
  assert.equal(steps.length, 3)
  const log = steps.find(step => step.key === 'log-saet').body
  assert.ok(log.includes('starte med vægt og dagsform på Hjem'))
  assert.ok(log.includes('passet kommer, når din coach har lagt det'))
  assert.doesNotMatch(log, /[–—]/)
})
