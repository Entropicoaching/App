// ORDRE 2784: model for coachens korte videosvar (loft 60 s, 720p, ca. 1,5 Mbps, egen sti).
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  anslaaCoachvideoBytes, coachvideoMarkoer, coachvideoSti, kameraKrav, laesCoachvideo, tjekOptagelse, tjekValgtFil, vaelgVideotype, videoEndelse,
  COACHVIDEO_MAX_BYTES, COACHVIDEO_MAX_MS,
} from './videoCoachvideo.mjs'

test('ordre 2784: videotype vælges mp4 før webm (2797), webm kun uden mp4', () => {
  assert.equal(vaelgVideotype(() => true), 'video/mp4;codecs=avc1.42E01E,mp4a.40.2')
  assert.equal(vaelgVideotype(t => t === 'video/mp4'), 'video/mp4')
  assert.equal(vaelgVideotype(t => t.startsWith('video/webm')), 'video/webm;codecs=vp8,opus')
  assert.equal(vaelgVideotype(t => t.startsWith('video/mp4')), 'video/mp4;codecs=avc1.42E01E,mp4a.40.2')
  assert.equal(vaelgVideotype(() => false), '')
  assert.equal(vaelgVideotype(null), '')
  assert.equal(videoEndelse('video/mp4;codecs=avc1'), 'mp4')
  assert.equal(videoEndelse('audio/webm'), '')
})

test('ordre 2784: stien er egen bucket-mappe, kun videoendelser', () => {
  const a = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', v = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
  assert.equal(coachvideoSti({ athleteId: a, analysisId: v, id, mime: 'video/webm;codecs=vp8,opus' }), `${a}/${v}/${id}.webm`)
  assert.equal(coachvideoSti({ athleteId: a, analysisId: v, id, mime: 'audio/webm' }), '')
})

test('ordre 2784: 60 s ved 1,5 Mbps og lyd er ca. 11,7 MB, under filloftet', () => {
  const b = anslaaCoachvideoBytes(COACHVIDEO_MAX_MS)
  assert.ok(b > 11e6 && b < 12e6, String(b))
  assert.ok(b < COACHVIDEO_MAX_BYTES)
})

test('ordre 2784: kameraet beder om højst 720p', () => {
  const k = kameraKrav()
  assert.equal(k.video.height.max, 720)
  assert.equal(k.audio.echoCancellation, true)
})

test('ordre 2784: kamerarullens fil afvises over grænsen med dansk tekst', () => {
  const mp4 = { type: 'video/mp4', size: 5e6 }
  assert.equal(tjekValgtFil(mp4, 30).ok, true)
  assert.equal(tjekValgtFil(mp4, NaN).ok, true)
  const stor = tjekValgtFil({ type: 'video/mp4', size: COACHVIDEO_MAX_BYTES + 1 }, 10)
  assert.equal(stor.ok, false); assert.match(stor.fejl, /Højst 15 MB og 60 sekunder/)
  const lang = tjekValgtFil(mp4, 61)
  assert.equal(lang.ok, false); assert.match(lang.fejl, /Højst 60 sekunder/)
  assert.equal(tjekValgtFil({ type: 'image/png', size: 10 }, 5).ok, false)
  assert.equal(tjekValgtFil(null).ok, false)
})

test('ordre 2784: optagelse tjekkes for størrelse og længde; markøren klemmes', () => {
  assert.equal(tjekOptagelse({ bytes: 1e6, durationMs: 5000 }).ok, true)
  assert.equal(tjekOptagelse({ bytes: COACHVIDEO_MAX_BYTES + 1, durationMs: 5000 }).ok, false)
  assert.equal(tjekOptagelse({ bytes: 1e6, durationMs: 200 }).ok, false)
  const m = coachvideoMarkoer({ id: 'x', durationMs: 99999, fokus: '  Brystet op  ' })
  assert.deepEqual(m, { id: 'x', duration_ms: 60000, focus: 'Brystet op' })
  assert.equal(coachvideoMarkoer({ id: 'x', durationMs: 5000, fokus: '' }).focus, null)
  assert.equal(laesCoachvideo({ coachvideo: m }).id, 'x')
  assert.equal(laesCoachvideo({ coachvideo: { duration_ms: 1 } }), null)
  assert.equal(laesCoachvideo(null), null)
})
