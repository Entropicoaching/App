// Ordre 4374: coachens "Fremgang" på atletkortet bruger 4366's beregning (hovedloeftUger) og viser seneste top set,
// e1RM og ændringen mod ugen før. Knappen findes kun, når CoachScreen beder om den. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import AthleteOverview from './AthleteOverview.mjs'
import { coachFremgangLinjer } from './CoachFremgang4374.mjs'
import { hovedloeftUger } from '../session/fremgang/topSetFremgang.mjs'

const NOW = Date.parse('2026-12-16T08:00:00Z')
const log = (name, weight, reps, logged_at, rpe_actual = null) => ({ weight, reps_completed: reps, rpe_actual, logged_at, skipped: false, exercises: { name } })

test('4374: seneste top set, e1RM og ændring mod ugen før fra hovedloeftUger', () => {
  const lifts = hovedloeftUger([
    log('Squat', 145, 3, '2026-12-01T17:00:00Z', 8), log('Squat', 150, 3, '2026-12-08T17:00:00Z', 8),
    log('Squat', 127.5, 5, '2026-12-08T17:10:00Z', 7), log('Dødløft', 180, 2, '2026-12-08T17:00:00Z'),
  ], { now: NOW, uger: 2 })
  assert.deepEqual(coachFremgangLinjer(lifts.find(l => l.key === 'squat')),
    { seneste: 'Uge 50: 150 kg × 3 @ RPE 8 · e1RM 165 kg', aendring: 'Mod uge 49: +5 kg, e1RM +5 kg' })
  assert.deepEqual(coachFremgangLinjer(lifts.find(l => l.key === 'doedloeft')),
    { seneste: 'Uge 50: 180 kg × 2 · e1RM 192 kg', aendring: 'Ingen uge før med tunge sæt.' })
  assert.equal(coachFremgangLinjer({ uger: [] }), null)
})

test('4374: fald vises med minus', () => {
  const [sq] = hovedloeftUger([log('Squat', 150, 3, '2026-12-01T17:00:00Z'), log('Squat', 147.5, 3, '2026-12-08T17:00:00Z')], { now: NOW, uger: 2 })
  assert.equal(coachFremgangLinjer(sq).aendring, 'Mod uge 49: −2,5 kg, e1RM −3 kg')
})

const context = { day: '2026-12-16', athletes: [{ id: 'a1', name: 'Testatlet' }], plans: {}, calendarReady: true, complete: true, logs: { complete: true, rows: [] } }

test('4374: knappen "Fremgang" står på atletkortet, kun når den er bedt om, og intet hentes før tryk', () => {
  let hentet = 0
  const med = renderToStaticMarkup(h(AthleteOverview, { context, openProfile: () => {}, fremgang: () => { hentet++; return [] } }))
  assert.match(med, /data-coach-fremgang-knap="a1"[^>]*aria-expanded="false"[^>]*>Fremgang</)
  assert.match(med, /data-u11-kort="a1"/)
  assert.doesNotMatch(med, /data-coach-fremgang-panel/)
  assert.equal(hentet, 0)
  const uden = renderToStaticMarkup(h(AthleteOverview, { context, openProfile: () => {} }))
  assert.doesNotMatch(uden, /data-coach-fremgang-knap/)
})
