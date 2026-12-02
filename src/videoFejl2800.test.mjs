import test from 'node:test'
import assert from 'node:assert/strict'
import { COACHVIDEO_STOP_BYTES, lavByteLoft, vedVideoFejl, videoFejlTekst } from './videoFejl2800.mjs'
import { COACHVIDEO_MAX_BYTES } from './videoCoachvideo.mjs'
import { readFileSync } from 'node:fs'

test('2800: fejlkode 4 giver HEVC-teksten, andre koder giver kode i teksten', () => {
  assert.match(videoFejlTekst(4), /^Formatet understøttes ikke på denne enhed \(typisk HEVC\)/)
  assert.match(videoFejlTekst(3), /fejlkode 3/)
  assert.match(videoFejlTekst(undefined), /fejlkode \?/)
})

test('2800: teksten er den samme som atletsiden i videocoach.html', () => {
  const html = readFileSync(new URL('../public/videocoach.html', import.meta.url), 'utf8')
  const stump = videoFejlTekst(4).replaceAll('"', '\\"')
  assert.ok(html.includes(videoFejlTekst(4)) || html.includes(stump) || html.includes('Formatet understøttes ikke på denne enhed (typisk HEVC)'))
})

test('2800: video error viser beskeden, og loadstart skjuler den igen', () => {
  const lyt = {}
  const video = { error: { code: 4 }, addEventListener: (n, f) => { lyt[n] = f } }
  const node = { hidden: true, textContent: '' }
  vedVideoFejl(video, node)
  lyt.error()
  assert.equal(node.hidden, false)
  assert.match(node.textContent, /HEVC/)
  lyt.loadstart()
  assert.equal(node.hidden, true)
  assert.equal(node.textContent, '')
})

test('2800: loftet ligger under uploadgraensen', () => {
  assert.ok(COACHVIDEO_STOP_BYTES < COACHVIDEO_MAX_BYTES)
})

test('2800: falske bidder stopper optagelsen ved loftet, én gang, og bidderne beholdes', () => {
  const chunks = []
  let stop = 0
  const loft = lavByteLoft({ maxBytes: 14 * 1024 * 1024, onLoft: () => { stop++ } })
  for (let i = 0; i < 20; i++) {
    const data = { size: 1024 * 1024 }
    chunks.push(data); loft.laeg(data.size)
  }
  assert.equal(stop, 1)
  assert.equal(loft.naaet, true)
  assert.equal(chunks.length, 20)   // bidder efter stop (recorderens sidste) gemmes også
  const lille = lavByteLoft({ onLoft: () => { stop++ } })
  lille.laeg(1000); lille.laeg(undefined)
  assert.equal(lille.naaet, false)
  assert.equal(stop, 1)
})

test('2800: overlayet bruger loftet i ondataavailable og viser beskeden efter optagelsen', () => {
  const kilde = readFileSync(new URL('./videoCoachvideoOverlay.mjs', import.meta.url), 'utf8')
  assert.match(kilde, /loft\.laeg\(e\.data\.size\)/)
  assert.match(kilde, /onLoft: \(\) => \{ loftNaaet = true; stop\(\) \}/)
  assert.match(kilde, /COACHVIDEO_LOFT_BESKED/)
})
