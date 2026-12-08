import test from 'node:test'
import assert from 'node:assert/strict'
import { videoFeedbackText, coachFokus } from './ulaestBesked.mjs'

// Ordre 3364: Hjem viser samme nyeste fokus som pas-kortet, også når et skriftligt fokus findes.
const at = '2026-12-01T10:00:00Z'
const video = athlete_feedback => ({ id: 'synthetic-v', status: 'shared', shared_at: at, athlete_feedback })

test('skriftligt fokus plus nyere talesvar med fokus giver talesvarets fokus', () => {
  const fb = { focus: [{ text: 'Brystet op' }], talesvar: { id: 't', at, focus: 'Dyb vejrtrækning' } }
  assert.equal(videoFeedbackText(video(fb)), 'Dyb vejrtrækning')
  assert.equal(videoFeedbackText(video(fb)), coachFokus(fb))
})

test('skriftligt fokus plus coachvideo med fokus giver coachvideoens fokus', () => {
  const fb = { focus: [{ text: 'Brystet op' }], next_set: [{ text: 'Tæt stang' }], coachvideo: { id: 'c', at, focus: 'Tryk op i hælene' } }
  assert.equal(videoFeedbackText(video(fb)), 'Tryk op i hælene')
})

test('kun skriftligt giver det skriftlige', () => {
  assert.equal(videoFeedbackText(video({ focus: [{ text: 'Brystet op' }], works: [{ text: 'Tæt stang' }] })), 'Brystet op')
  assert.equal(videoFeedbackText(video({ works: [{ text: 'Tæt stang' }] })), 'Tæt stang')
})

test('markør uden fokus lader skriften stå', () => {
  assert.equal(videoFeedbackText(video({ focus: [{ text: 'Brystet op' }], talesvar: { id: 't', at, focus: null } })), 'Brystet op')
})
