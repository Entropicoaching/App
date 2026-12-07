import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h, act, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { opdaterKostPakke, lytTilForgrund, nulstilKostPakkeLive, noterKostPakkeLaest, KOST_PAKKE_LIVE_MS } from './kostPakkeLive.mjs'
import { kostSynlig } from './kostValg.mjs'
import HomeSession from '../entropi2/home/HomeSession.mjs'
import { sessionRecordFixture } from '../entropi2/session/sessionRecordFixture.mjs'
import { sessionReactDocument } from '../entropi2/session/sessionQuickSetReactDom.mjs'

// Ordre 3051: coachen aktiverer første kostplan, mens klienten har appen åben. Syntetiske id'er.
const ur = start => { let t = start; return { now: () => t, frem: ms => { t += ms } } }

test('3051: false til true sætter feltet på samme række og kalder værten', async () => {
  nulstilKostPakkeLive()
  const athlete = { id: 'syntetisk-3051-a', kostPakke: false }
  let tegnet = 0, kald = 0
  const ok = await opdaterKostPakke(athlete, { read: async ({ athleteId }) => { kald++; assert.equal(athleteId, athlete.id); return true },
    onAktiveret: () => tegnet++ })
  assert.equal(ok, true); assert.equal(athlete.kostPakke, true); assert.equal(tegnet, 1); assert.equal(kald, 1)
  assert.equal(kostSynlig(athlete), true)
  // Har atleten allerede Kost, læses intet; true bliver aldrig til false under fingrene.
  assert.equal(await opdaterKostPakke(athlete, { read: async () => { kald++; return false } }), false)
  assert.equal(kald, 1); assert.equal(athlete.kostPakke, true)
})

test('3051: læsefejl, kast og false beholder værdien', async () => {
  for (const read of [async () => undefined, async () => { throw Error('net') }, async () => false]) {
    nulstilKostPakkeLive()
    const athlete = { id: 'syntetisk-3051-b', kostPakke: false }
    let tegnet = 0
    assert.equal(await opdaterKostPakke(athlete, { read, onAktiveret: () => tegnet++ }), false)
    assert.equal(athlete.kostPakke, false); assert.equal(tegnet, 0)
    assert.equal(kostSynlig(athlete), false)
  }
})

test('3051: højst én læsning pr. 60 s pr. atlet, login-læsningen tæller med', async () => {
  nulstilKostPakkeLive()
  const c = ur(1_000_000), athlete = { id: 'syntetisk-3051-c', kostPakke: false }
  let kald = 0
  const read = async () => { kald++; return false }
  await opdaterKostPakke(athlete, { read, now: c.now })
  await opdaterKostPakke(athlete, { read, now: c.now })
  c.frem(KOST_PAKKE_LIVE_MS - 1); await opdaterKostPakke(athlete, { read, now: c.now })
  assert.equal(kald, 1)
  c.frem(1); await opdaterKostPakke(athlete, { read, now: c.now })
  assert.equal(kald, 2)
  noterKostPakkeLaest(athlete.id, c.now()); c.frem(30000); await opdaterKostPakke(athlete, { read, now: c.now })
  assert.equal(kald, 2)
  // En anden atlet har sin egen grænse.
  await opdaterKostPakke({ id: 'syntetisk-3051-d', kostPakke: false }, { read, now: c.now })
  assert.equal(kald, 3)
})

test('3051: forgrund er synlig fane eller fokus; afmelding fjerner begge', () => {
  const win = new EventTarget(), doc = Object.assign(new EventTarget(), { visibilityState: 'visible' })
  let n = 0
  const afmeld = lytTilForgrund(() => n++, { win, doc })
  win.dispatchEvent(new Event('focus')); doc.dispatchEvent(new Event('visibilitychange'))
  assert.equal(n, 2)
  doc.visibilityState = 'hidden'; doc.dispatchEvent(new Event('visibilitychange'))
  assert.equal(n, 2)
  afmeld(); doc.visibilityState = 'visible'
  win.dispatchEvent(new Event('focus')); doc.dispatchEvent(new Event('visibilitychange'))
  assert.equal(n, 2)
})

// Værten efterligner AthleteView: rækken i state, Kost-fanen ud fra kostSynlig, HomeSession som barn.
async function vaert(t, { read, athlete }) {
  nulstilKostPakkeLive()
  const f = sessionRecordFixture(t, { athlete }), doc = sessionReactDocument(), host = doc.createElement('div')
  f.p.athleteId = athlete.id
  doc.body.append(host)
  const win = new EventTarget()
  const replacements = { window: doc.defaultView, IS_REACT_ACT_ENVIRONMENT: true,
    addEventListener: win.addEventListener.bind(win), removeEventListener: win.removeEventListener.bind(win),
    setTimeout: f.clock.setTimeout, clearTimeout: f.clock.clearTimeout, setInterval() { return 1 }, clearInterval() {} }
  const originals = Object.fromEntries(Object.keys(replacements).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]))
  for (const [key, value] of Object.entries(replacements)) Object.defineProperty(globalThis, key, { configurable: true, value })
  const root = createRoot(host)
  function App() {
    const [, update] = useState(0)
    f.onChange(() => update(n => n + 1))
    return h('div', null,
      h('nav', { 'data-fane': kostSynlig(f.p.athlete) ? 'kost' : 'ingen' }),
      h(HomeSession, { ...f.p, readHomeRecordHistory: async () => ({ status: 'ready', complete: true, athleteId: athlete.id, rows: [] }),
        readHomeRpeLastTime: async () => false, readCoachWarmupTemplates: async () => [], readHomeLastSets: async () => ({}),
        readKostPakke: read }))
  }
  t.after(async () => {
    await act(async () => root.unmount())
    for (const [key, value] of Object.entries(originals)) {
      if (value) Object.defineProperty(globalThis, key, value); else delete globalThis[key]
    }
  })
  await act(async () => { root.render(h(App)); await new Promise(resolve => setImmediate(resolve)) })
  const fane = () => host.querySelector('nav').getAttribute('data-fane')
  const fokus = async () => act(async () => { win.dispatchEvent(new Event('focus')); await new Promise(resolve => setImmediate(resolve)) })
  return { f, fane, fokus }
}

test('3051: Kost-fanen kommer uden genindlæsning, når coachen aktiverer under åben app', async t => {
  let aktiv = false, kald = 0
  const athlete = { id: 'syntetisk-3051-e', kostPakke: false }
  const v = await vaert(t, { athlete, read: async () => { kald++; return aktiv } })
  assert.equal(v.fane(), 'ingen'); assert.equal(kald, 1)
  aktiv = true
  await v.fokus()
  assert.equal(kald, 1, 'inden for 60 s læses ikke igen')
  nulstilKostPakkeLive()
  await v.fokus()
  assert.equal(kald, 2)
  assert.equal(v.fane(), 'kost')
  assert.equal(v.f.p.athlete, athlete, 'samme række, så trænings-lease består')
})

test('3051: læsefejl under åben app beholder skjult Kost', async t => {
  const athlete = { id: 'syntetisk-3051-f', kostPakke: false }
  const v = await vaert(t, { athlete, read: async () => { throw Error('net') } })
  nulstilKostPakkeLive(); await v.fokus()
  assert.equal(v.fane(), 'ingen'); assert.equal(athlete.kostPakke, false)
})
