// ORDRE 2820: modellen bag atletens video med stangbane. Syntetiske tal, ingen atletdata.
import test from 'node:test'
import assert from 'node:assert/strict'
import { activeRep, barPathTrack, measuredFindings, pointsReached, repSummary, resolvePlaybackUrl, speedText } from './atletVideoTracker.mjs'
import { atletTrackerFlag, DEFAULT_ATLET_VIDEO_TRACKER, videoFeedbackPlaybackEnabled } from './videoFeedbackPlayback.mjs'

const store = values => ({ getItem: key => values[key] ?? null })

test('afbryderen er slukket som standard og tændes kun med vat2820=1 eller vc-atlet-tracker', () => {
  assert.equal(DEFAULT_ATLET_VIDEO_TRACKER, false)
  assert.equal(atletTrackerFlag(store({}), ''), false)
  assert.equal(atletTrackerFlag(store({}), '?vat2820=1'), true)
  assert.equal(atletTrackerFlag(store({}), '?vat2820=1&vat2820=1'), false)
  assert.equal(atletTrackerFlag(store({}), '?vat2820=0'), false)
  assert.equal(atletTrackerFlag(store({ 'vc-atlet-tracker': '1' }), ''), true)
  assert.equal(videoFeedbackPlaybackEnabled(store({}), '?vat2820=1'), true, 'kortet viser indgangen')
  assert.equal(videoFeedbackPlaybackEnabled(store({}), ''), false)
})

test('bar_path fra videosiden bliver punkter med tid i videoens pixels', () => {
  const track = barPathTrack({ encoding: 'delta_int', x0: 100, y0: 400, dx: [0, 2, -1], dy: [-10, -20, -5], t0_s: 0.5, dt_s: 0.1, width_px: 360, height_px: 640 })
  assert.equal(track.width, 360)
  assert.deepEqual(track.points.map(p => [p.x, p.y]), [[100, 400], [100, 390], [102, 370], [101, 365]])
  assert.ok(Math.abs(track.end - 0.8) < 1e-9)
  assert.equal(pointsReached(track, 0.4), 0)
  assert.equal(pointsReached(track, 0.6), 2)
  assert.equal(pointsReached(track, 5), 4)
  assert.ok(barPathTrack({ x0: 1, y0: 2, dx: [1], dy: [1], t0: 0, dt: 0.1, w: 10, h: 20 }), 'ældre form')
})

test('ugyldig eller tidløs bane giver null', () => {
  assert.equal(barPathTrack(null), null)
  assert.equal(barPathTrack({ x0: 1, y0: 2, dx: [1], dy: [1] }), null)
  assert.equal(barPathTrack({ x0: 1, y0: 2, dx: [1, 2], dy: [1], t0_s: 0, dt_s: 0.1, width_px: 1, height_px: 1 }), null)
  assert.equal(barPathTrack({ x0: 1, y0: 2, dx: Array(241).fill(1), dy: Array(241).fill(1), t0_s: 0, dt_s: 0.1, width_px: 1, height_px: 1 }), null)
  assert.equal(barPathTrack({ x0: 1, y0: 2, dx: [1], dy: [1], t0_s: 0, dt_s: 0, width_px: 1, height_px: 1 }), null)
})

test('reps med fart, aktiv rep og dansk komma', () => {
  const reps = repSummary([
    { index: 1, start_s: 0.4, end_s: 1.9, valid: true, metrics: { mean_concentric_velocity_m_s: { value: 0.456, unit: 'm_s' } } },
    { index: 2, start_s: 2.1, end_s: 3.6, valid: false, metrics: {} },
    { index: 3, start_s: 'x', end_s: 1 },
  ])
  assert.equal(reps.length, 2)
  assert.equal(speedText(reps[0].speed), '0,46 m/s')
  assert.equal(speedText(reps[1].speed), 'fart ikke målt')
  assert.equal(reps[1].valid, false)
  assert.equal(activeRep(reps, 1), 1)
  assert.equal(activeRep(reps, 2.0), null)
  assert.equal(activeRep(reps, 3), 2)
})

test('målte fund: kun det der virker og fokus, uden præfiks, højst fire', () => {
  const out = measuredFindings([
    { kind: 'works', summary: 'OK: Stabil bane' }, { kind: 'focus', summary: 'FLAG: Farten falder' },
    { kind: 'context', summary: 'NOTE: kamera' }, { kind: 'uncertain', summary: 'måske' },
    { kind: 'focus', summary: 'OBS: a' }, { kind: 'focus', summary: 'OBS: b' }, { kind: 'focus', summary: 'OBS: c' },
  ])
  assert.deepEqual(out[0], { kind: 'works', text: 'Stabil bane' })
  assert.equal(out[1].text, 'Farten falder')
  assert.equal(out.length, 4)
})

test('adressen: videolageret først, ellers Supabase, ellers null', async () => {
  assert.equal(await resolvePlaybackUrl({ videoPath: 'a/b.mp4', lager: async () => 'r2', storage: async () => 's' }), 'r2')
  assert.equal(await resolvePlaybackUrl({ videoPath: 'a/b.mp4', lager: async () => null, storage: async () => 's' }), 's')
  assert.equal(await resolvePlaybackUrl({ videoPath: 'a/b.mp4', lager: async () => { throw new Error('net') }, storage: async () => null }), null)
  assert.equal(await resolvePlaybackUrl({ videoPath: null, lager: async () => 'r2' }), null)
})
