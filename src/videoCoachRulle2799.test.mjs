// ORDRE 2799: kamerarulle-klip (quicktime, store filer) trykkes ned til 720p/1,5 Mbps og ender som mp4.
import test from 'node:test'
import assert from 'node:assert/strict'
import { dimensions720, RULLE_PROFIL, skalTrykkesNed, tjekRulleFil, trykRulleFilNed } from './videoCoachRulle2799.mjs'
import { COACHVIDEO_MAX_BYTES } from './videoCoachvideo.mjs'
import { fixture } from './videoOptag2Fakes.mjs'

test('ordre 2799: quicktime og store filer skal trykkes ned, mp4/webm under loftet ikke', () => {
  assert.equal(skalTrykkesNed({ type: 'video/quicktime', size: 1e6 }), true)
  assert.equal(skalTrykkesNed({ type: 'video/mp4', size: COACHVIDEO_MAX_BYTES + 1 }), true)
  assert.equal(skalTrykkesNed({ type: 'video/mp4', size: 5e6 }), false)
  assert.equal(skalTrykkesNed({ type: 'video/webm;codecs=vp8', size: 5e6 }), false)
})

test('ordre 2799: quicktime accepteres til valg, over 60 s afvises med dansk besked, ikke-video afvises', () => {
  assert.equal(tjekRulleFil({ type: 'video/quicktime', size: 90e6 }, NaN).ok, true)
  assert.equal(tjekRulleFil({ type: 'video/quicktime', size: 90e6 }, 45).ok, true)
  const lang = tjekRulleFil({ type: 'video/quicktime', size: 1e6 }, 75)
  assert.equal(lang.ok, false); assert.match(lang.fejl, /Vælg et kortere klip, højst 60 sekunder/)
  assert.equal(tjekRulleFil({ type: 'image/png', size: 1 }, 5).ok, false)
  assert.equal(tjekRulleFil(null).ok, false)
})

test('ordre 2799: 720p holder højden under 720 og bredden under 1280', () => {
  assert.deepEqual(dimensions720(1080, 1920), { width: 404, height: 720 })
  assert.deepEqual(dimensions720(3840, 2160), { width: 1280, height: 720 })
  assert.deepEqual(dimensions720(640, 360), { width: 640, height: 360 })
})

function lavTryk(f, { type = 'video/mp4', bytes = 3 } = {}) {
  let lærred, profil
  const canvas = f.media.canvas
  f.media.canvas = () => (lærred = canvas())
  f.media.recorder = (stream, p) => {
    profil = p
    const r = { state: 'inactive', mimeType: type,
      start() { this.state = 'recording'; this.onstart() },
      stop() { this.state = 'inactive'; this.ondataavailable?.({ data: { size: bytes } }); this.onstop?.() } }
    return r
  }
  f.media.file = (dele, t) => ({ size: bytes, name: 'ned', type: t })
  return { lærred: () => lærred, profil: () => profil }
}

test('ordre 2799: quicktime går gennem nedtrykning (720p, 1,5 Mbps, 40 s) og ender som mp4', async () => {
  const f = fixture(); const spor = lavTryk(f)
  f.preview.duration = 40; f.preview.videoWidth = 1080; f.preview.videoHeight = 1920
  const opg = trykRulleFilNed({ file: { type: 'video/quicktime', size: 80e6 }, video: f.preview, durationSec: 40, media: f.media,
    clock: { timeout: () => 1, clear() {} }, signal: new AbortController().signal })
  assert.deepEqual(spor.lærred() && { w: spor.lærred().width, h: spor.lærred().height }, { w: 404, h: 720 })
  assert.deepEqual(spor.profil(), RULLE_PROFIL)
  assert.equal(spor.profil().videoBitsPerSecond, 1500000)
  f.preview.currentTime = 40; f.preview.emit('timeupdate')
  const ud = await opg
  assert.equal(ud.ok, true); assert.equal(ud.file.type, 'video/mp4')
  f.api.dispose()
})

test('ordre 2799: for stor fil efter nedtrykning afvises med dansk besked', async () => {
  const f = fixture(); lavTryk(f, { bytes: COACHVIDEO_MAX_BYTES + 1 })
  f.preview.duration = 50; f.preview.videoWidth = 1920; f.preview.videoHeight = 1080
  const opg = trykRulleFilNed({ file: { type: 'video/quicktime', size: 200e6 }, video: f.preview, durationSec: 50, media: f.media,
    clock: { timeout: () => 1, clear() {} }, signal: new AbortController().signal })
  f.preview.currentTime = 50; f.preview.emit('timeupdate')
  const ud = await opg
  assert.equal(ud.ok, false); assert.match(ud.fejl, /stadig for stor efter nedtrykning/); assert.equal(ud.file, null)
  f.api.dispose()
})

test('ordre 2799: kan filen ikke afkodes, gives den danske formatbesked', async () => {
  const f = fixture()
  f.preview.duration = 30; f.preview.videoWidth = 1280; f.preview.videoHeight = 720
  f.media.canvas = () => { throw Error('canvas') }
  const opg = trykRulleFilNed({ file: { type: 'video/quicktime', size: 80e6 }, video: f.preview, durationSec: 30, media: f.media,
    clock: { timeout: () => 1, clear() {} }, signal: new AbortController().signal })
  const ud = await opg
  assert.equal(ud.ok, false); assert.match(ud.fejl, /Formatet understøttes ikke på denne enhed/)
  f.api.dispose()
})

test('ordre 2799: over 60 s afvises af compressVideo2 med loftet 60, standard er stadig 15', async () => {
  const f = fixture(); f.preview.duration = 90
  const ud = await trykRulleFilNed({ file: { type: 'video/quicktime', size: 1e6 }, video: f.preview, durationSec: 75, media: f.media,
    clock: { timeout: () => 1, clear() {} }, signal: new AbortController().signal })
  assert.equal(ud.ok, false)
})
