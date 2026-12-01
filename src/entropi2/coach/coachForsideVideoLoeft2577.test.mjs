// Ordre 2577: forsidens videorække viser løft, kg og reps som egen linje. Syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup as render } from 'react-dom/server'
import { productionFixture, athleteId } from './coachProductionFixture.mjs'
import { CoachView, videoLoeftTekst } from './CoachScreen.mjs'

const view = (video, tab) => {
  const p = productionFixture()
  p.coachMorningData.videos.rows = [{ id: 'v1', athlete_id: athleteId, status: 'draft', source_mode: 'athlete_submission', created_at: '2026-11-02T08:00:00Z', ...video }]
  return render(h(CoachView, { ...p, ...(tab ? { tab } : {}) }))
}

test('videoLoeftTekst: løft, kg og reps; manglende felter udelades', () => {
  assert.equal(videoLoeftTekst({ lift: 'squat', load_kg: 180, reps_count: 3 }), 'Squat 180 kg × 3')
  assert.equal(videoLoeftTekst({ lift: 'bench', load_kg: 92.5 }), 'Bænkpres 92,5 kg')
  assert.equal(videoLoeftTekst({ lift: 'deadlift', reps_count: 2 }), 'Dødløft × 2')
  assert.equal(videoLoeftTekst({ load_kg: 100 }), '')
  assert.equal(videoLoeftTekst({ lift: 'ukendt' }), '')
  assert.equal(videoLoeftTekst(null), '')
})

test('Forsiden (Kræver dit blik) viser løftet én gang', () => {
  const html = view({ lift: 'squat', load_kg: 180, reps_count: 3 })
  assert.equal(html.split('Squat 180 kg × 3').length, 2)
  assert.match(html, /Video venter på feedback/)
  assert.doesNotMatch(view({}), /data-coach-video-loeft/)
})

test('Indbakkens videorække viser løftet som ekstra linje og beholder grunden', () => {
  const html = view({ lift: 'squat', load_kg: 180, reps_count: 3 }, 'inbox')
  assert.equal(html.split('Squat 180 kg × 3').length, 2)
  assert.match(html, /Video venter på feedback · i går/)
  const none = view({}, 'inbox')
  assert.match(none, /Video venter på feedback/)
  assert.doesNotMatch(none, /data-coach-video-loeft/)
})
