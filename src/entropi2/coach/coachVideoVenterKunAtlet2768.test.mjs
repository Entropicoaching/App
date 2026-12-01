// Ordre 2768: "Video venter på feedback" tæller kun atletens indsendte videoer. Syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { productionFixture, athleteId } from './coachProductionFixture.mjs'
import { coachHomeModel } from './coachModel.mjs'

const videoRows = rows => {
  const p = productionFixture()
  p.coachMorningData.videos.rows = rows
  return coachHomeModel(p, new Date('2026-11-03T12:00:00Z')).inbox.filter(i => i.item?.kind === 'video').map(i => i.item.video.id)
}
const row = (id, source_mode) => ({ id, athlete_id: athleteId, status: 'draft', source_mode, created_at: '2026-11-02T08:00:00Z' })

test('Atletens indsendte kladde venter på feedback', () => {
  assert.deepEqual(videoRows([row('a1', 'athlete_submission')]), ['a1'])
})

test('Coach-oprettet kladde venter ikke på feedback', () => {
  assert.deepEqual(videoRows([row('c1', 'coach_web'), row('a1', 'athlete_submission')]), ['a1'])
})
