import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import HomeCheckIn, { MERE_GRUPPE } from './HomeCheckIn.mjs'
import { memoryStorage } from '../checkin/syntheticReact.mjs'

const props = { enabled: true, athleteId: 'synthetic-a', now: new Date('2026-11-04T12:00:00Z') }

test('ordre 2911: check-in er foldet og har et gruppenavn, så kun én i Mere i dag er åben', () => {
  const html = renderToStaticMarkup(h(HomeCheckIn, { ...props, storage: memoryStorage() }))
  const tag = html.match(/<details[^>]*data-home-checkin=""[^>]*>/)[0]
  assert.match(tag, new RegExp(`name="${MERE_GRUPPE}"`))
  assert.doesNotMatch(tag, /open/)
})

test('ordre 2911: ugens plan har samme gruppenavn som check-in', () => {
  const kilde = readFileSync(new URL('./AthleteHome.mjs', import.meta.url), 'utf8')
  assert.match(kilde, /'data-home-week-plan': '', name: MERE_GRUPPE/)
})
