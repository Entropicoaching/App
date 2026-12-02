// ORDRE 2789: "Gem som video" bygger rammer i rigtig rækkefølge, stopper ved slut og rører ikke netværket.
import test from 'node:test'
import assert from 'node:assert/strict'
import { delEllerGem, eksportMaal, forberedLyd, kanEksportere, rammeFor, rammeTider, vaelgVideotype, videoEndelse } from './videoTalesvarEksport.mjs'

const talesvar = {
  durationMs: 4000,
  events: [
    { t: 0, k: 'spil', v: 0 },
    { t: 1000, k: 'frys', v: 1 },
    { t: 1500, k: 'pil', p: [[0.2, 0.7], [0.5, 0.4]] },
    { t: 3000, k: 'ryd' },
  ],
}

test('ordre 2789: rammer er stigende, starter ved 0 og stopper ved talens slut', () => {
  const t = rammeTider(4000, 30)
  assert.equal(t[0], 0)
  assert.ok(t.every((x, i) => i === 0 || x > t[i - 1]), 'stigende')
  assert.ok(t.at(-1) <= 4000 && t.at(-1) > 3950, 'slutter ved videoens slut, ikke efter')
  assert.equal(t.length, 121)
  assert.deepEqual(rammeTider(0), [0])
  assert.deepEqual(rammeTider(-5), [0])
})

test('ordre 2789: hver ramme viser videoens tid og de streger, der står, i rigtig rækkefølge', () => {
  const rammer = rammeTider(4000, 10).map(ms => ({ ms, ...rammeFor(talesvar, ms) }))
  const ved = ms => rammer.find(r => r.ms === ms)
  assert.equal(ved(500).videoTid, 0.5)
  assert.equal(ved(500).former.length, 0)
  assert.equal(ved(1200).videoTid, 1, 'frys holder videoen')
  assert.equal(ved(1400).former.length, 0)
  assert.equal(ved(1600).former.length, 1, 'pilen kommer efter frys')
  assert.equal(ved(3000).former.length, 0, 'ryd fjerner den')
  const tider = rammer.map(r => r.videoTid)
  assert.ok(tider.every((x, i) => i === 0 || x >= tider[i - 1]), 'videoens tid går aldrig baglæns uden spol')
})

test('ordre 2789: mp4 vælges først, webm ellers, tom hvis intet kan', () => {
  assert.match(vaelgVideotype(t => t.startsWith('video/mp4')), /^video\/mp4/)
  assert.match(vaelgVideotype(t => t.startsWith('video/webm')), /^video\/webm/)
  assert.equal(vaelgVideotype(() => false), '')
  assert.equal(vaelgVideotype(() => { throw new Error('x') }), '')
  assert.equal(vaelgVideotype(null), '')
  assert.equal(videoEndelse('video/mp4;codecs=avc1'), 'mp4')
  assert.equal(videoEndelse('video/webm'), 'webm')
  assert.equal(videoEndelse('audio/webm'), '')
})

test('ordre 2789: mål bliver lige tal og højst 720 i bredden', () => {
  assert.deepEqual(eksportMaal(1080, 1920), { w: 720, h: 1280 })
  assert.deepEqual(eksportMaal(360, 640), { w: 360, h: 640 })
  const m = eksportMaal(361, 641)
  assert.ok(m.w % 2 === 0 && m.h % 2 === 0)
})

test('ordre 2789: uden MediaRecorder kan der ikke eksporteres, og knappen skjules', () => {
  assert.equal(kanEksportere({}), false)
  assert.equal(kanEksportere({ MediaRecorder: { isTypeSupported: () => true }, document: { createElement: () => ({}) } }), false)
  assert.equal(kanEksportere({ MediaRecorder: { isTypeSupported: () => true }, document: { createElement: () => ({ captureStream() {} }) } }), true)
})

test('ordre 2789: deling bruger fil via share, ellers download, og kalder aldrig fetch', async () => {
  let fetchKald = 0
  const gammelFetch = globalThis.fetch
  globalThis.fetch = () => { fetchKald++; return Promise.reject(new Error('intet netværk')) }
  try {
    const blob = new Blob(['x'], { type: 'video/mp4' })
    class Fil { constructor(dele, navn, o) { this.navn = navn; this.type = o.type } }
    const delt = []
    const env1 = { File: Fil, navigator: { canShare: () => true, share: async d => { delt.push(d) } } }
    assert.equal(await delEllerGem(blob, 'mp4', env1), 'delt')
    assert.equal(delt[0].files[0].navn, 'coachens-gennemgang.mp4')
    const klik = []
    const env2 = { File: Fil, navigator: {}, URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} },
      document: { createElement: () => ({ click() { klik.push(this.download) }, remove() {} }), body: { append() {} } } }
    assert.equal(await delEllerGem(blob, 'webm', env2), 'hentet')
    assert.deepEqual(klik, ['coachens-gennemgang.webm'])
    const env3 = { ...env1, navigator: { canShare: () => true, share: async () => { throw Object.assign(new Error('x'), { name: 'AbortError' }) } } }
    assert.equal(await delEllerGem(blob, 'mp4', env3), 'afbrudt')
  } finally { globalThis.fetch = gammelFetch }
  assert.equal(fetchKald, 0)
})

// Ordre 2798: Safari tillader AudioContext.resume og audio.play kun i samme tik som brugertrykket.
function falskSafari() {
  const s = { tryk: true, resumeOk: 0, resumeNej: 0, playOk: 0, playNej: 0, contexts: 0 }
  class AC { constructor() { s.contexts++ } resume() { if (s.tryk) { s.resumeOk++; return Promise.resolve() } s.resumeNej++; return Promise.reject(new Error('NotAllowed')) } }
  class Lyd { play() { if (s.tryk) { s.playOk++; return Promise.resolve() } s.playNej++; return Promise.reject(new Error('NotAllowed')) } pause() { s.paused = true } }
  return { s, env: { AudioContext: AC, Audio: Lyd } }
}

test('ordre 2798: lyd oplåses synkront i trykket, før første await', async () => {
  const { s, env } = falskSafari()
  const f = forberedLyd({ audioUrl: 'blob:lyd', env })
  s.tryk = false // trykkets tik er slut: alt senere afvises
  await Promise.resolve()
  assert.ok(f.ac && f.audio)
  assert.equal(f.audio.src, 'blob:lyd')
  assert.equal(f.audio.crossOrigin, 'anonymous')
  assert.deepEqual([s.resumeOk, s.playOk, s.resumeNej, s.playNej, s.contexts], [1, 1, 0, 0, 1])
  assert.equal(s.paused, true, 'tavs afspilning sættes straks på pause')
})

test('ordre 2798: uden AudioContext eller ved fejl gives intet, så eksporten bruger den gamle vej', () => {
  assert.equal(forberedLyd({ audioUrl: 'x', env: {} }), null)
  assert.equal(forberedLyd({ audioUrl: 'x', env: { Audio: class {}, AudioContext: class { constructor() { throw new Error('nej') } } } }), null)
})

test('ordre 2798: afvist resume eller play i trykket vælter ikke oplåsningen', async () => {
  const { s, env } = falskSafari(); s.tryk = false
  const f = forberedLyd({ audioUrl: 'x', env })
  await new Promise(r => setTimeout(r, 0))
  assert.ok(f, 'giver stadig ac og audio; eksporten forsøger igen')
})
