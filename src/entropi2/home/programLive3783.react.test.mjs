import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h, act, useState } from 'react'
import { createRoot } from 'react-dom/client'
import HomeSession from './HomeSession.mjs'
import { maaLaeseProgram, nulstilProgramLive, PROGRAM_LIVE_MS } from './programLive.mjs'
import { sessionRecordFixture } from '../session/sessionRecordFixture.mjs'
import { sessionReactDocument } from '../session/sessionQuickSetReactDom.mjs'

// Ordre 3783: ny atlet uden program; coachen tildeler programmet, mens atleten er inde.
// Før stod "Din coach er ved at lægge dit program" til genindlæsning, fordi programmet kun blev læst ved login.

test('3783: login-læsningen tæller med; derefter højst én læsning pr. 60 s pr. atlet', () => {
  nulstilProgramLive()
  assert.equal(maaLaeseProgram('a', 0), false, 'første gang er login-læsningen netop sket')
  assert.equal(maaLaeseProgram('a', PROGRAM_LIVE_MS - 1), false)
  assert.equal(maaLaeseProgram('a', PROGRAM_LIVE_MS), true)
  assert.equal(maaLaeseProgram('a', PROGRAM_LIVE_MS + 1), false)
  assert.equal(maaLaeseProgram('b', PROGRAM_LIVE_MS + 1), false, 'pr. atlet')
  assert.equal(maaLaeseProgram('', 0), false)
  assert.equal(maaLaeseProgram(undefined, 0), false)
})

// Værten efterligner AthleteView: tomt program efter login, onRetryProgram læser weeks igen.
async function vaert(t, { tildelt, extra = {} }) {
  nulstilProgramLive()
  let nu = 1_000_000
  t.mock.method(Date, 'now', () => nu)
  const athlete = { id: 'syntetisk-3783-atlet' }
  const f = sessionRecordFixture(t, { athlete, athleteId: athlete.id, allWeeks: [], currentWeek: null, programLoading: false,
    programError: false, offlineSnapshotAt: null, ...extra })
  const week = { ...f.week, athlete_id: athlete.id }
  let rerender = () => {}, laesninger = 0
  f.p.onRetryProgram = async () => {
    laesninger++
    f.p.programLoading = true; rerender()
    await new Promise(resolve => setImmediate(resolve))
    if (tildelt()) { f.p.allWeeks = [week]; f.p.currentWeek = week }
    f.p.programLoading = false; rerender()
  }
  const doc = sessionReactDocument(), host = doc.createElement('div')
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
    rerender = () => update(n => n + 1)
    f.onChange(rerender)
    return h(HomeSession, { ...f.p, readHomeRecordHistory: async () => ({ status: 'ready', complete: true, athleteId: athlete.id, rows: [] }),
      readHomeRpeLastTime: async () => false, readCoachWarmupTemplates: async () => [], readHomeLastSets: async () => ({}) })
  }
  t.after(async () => {
    await act(async () => root.unmount())
    for (const [key, value] of Object.entries(originals)) {
      if (value) Object.defineProperty(globalThis, key, value); else delete globalThis[key]
    }
  })
  const vent = async () => { for (let i = 0; i < 6; i++) await new Promise(resolve => setImmediate(resolve)) }
  await act(async () => { root.render(h(App)); await vent() })
  return {
    f, tekst: () => host.textContent, get laesninger() { return laesninger },
    fokus: async () => act(async () => { win.dispatchEvent(new Event('focus')); await vent() }),
    tid: ms => { nu += ms },
  }
}

const VENTER = /Din coach er ved at lægge dit program/

test('3783: program tildelt under åben app kommer på Hjem uden genindlæsning', async t => {
  let tildelt = false
  const v = await vaert(t, { tildelt: () => tildelt })
  assert.match(v.tekst(), VENTER)
  assert.equal(v.laesninger, 0, 'login-læsningen er netop sket')
  tildelt = true
  await v.fokus()
  assert.equal(v.laesninger, 0, 'inden for 60 s læses ikke igen')
  v.tid(PROGRAM_LIVE_MS)
  await v.fokus()
  assert.equal(v.laesninger, 1)
  assert.doesNotMatch(v.tekst(), VENTER)
  assert.equal(v.f.p.allWeeks.length, 1)
  v.tid(PROGRAM_LIVE_MS)
  await v.fokus()
  assert.equal(v.laesninger, 1, 'med program læses ikke igen')
})

test('3783: stadig tomt giver ingen løkke', async t => {
  const v = await vaert(t, { tildelt: () => false })
  v.tid(PROGRAM_LIVE_MS); await v.fokus()
  assert.equal(v.laesninger, 1)
  assert.match(v.tekst(), VENTER)
  await v.fokus()
  assert.equal(v.laesninger, 1, 'tomt svar sætter ingen ny læsning i gang')
})

for (const extra of [{ readOnly: true }, { coachOwnTraining: true }, { offlineSnapshotAt: '2026-11-05T11:00:00Z' }, { programError: true }]) {
  test(`3783: ingen genlæsning ved ${JSON.stringify(extra)}`, async t => {
    const v = await vaert(t, { tildelt: () => true, extra })
    v.tid(PROGRAM_LIVE_MS); await v.fokus()
    assert.equal(v.laesninger, 0)
  })
}
