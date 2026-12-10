import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ATHLETE_ONBOARDING_GUIDE_STEPS, onboardingGuideSteps } from './athleteOnboardingGuide.js'

// Ordre 3244: en forvirret atlet finder aldrig kontakten selv. Guiden nævner den i én sætning, uden nyt trin.
const KONTAKT = 'Under Mere, Mig kan du slå Vis kun mit program til eller fra igen'

test('guidens velkomsttrin nævner Vis kun mit program i alle tre varianter, uden nyt trin', () => {
  for (const kontekst of [undefined, { pas: 'i-dag' }, { pas: 'senere', dato: 'mandag den 1. december' }, { pas: 'intet' }]) {
    const steps = onboardingGuideSteps(kontekst)
    assert.equal(steps.length, 3)
    assert.ok(steps[0].body.includes(KONTAKT), JSON.stringify(kontekst))
  }
  assert.equal(ATHLETE_ONBOARDING_GUIDE_STEPS.length, 3)
})
