import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import KostIDag from './KostIDag.mjs'
import { propsOf, button, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'

// 3783: ny atlet uden tidligere hentet log; fejler læsningen, stod "Kost i dag" på "Henter dagens kost…" for evigt.
// Fejlen og "Hent igen" lå kun i det lukkede lag "Uge og indkøb". Kortet skal sige det og kunne hente igen.
const athleteId = 'syntetisk-atlet-3783', date = '2026-12-10'
const sub = () => () => {}
const fejl = { athleteId, date, phase: 'load-error', loaded: false, message: 'Kostloggen kunne ikke hentes. Prøv igen.' }
const plan = { phase: 'ready', mode: 'plan', meals: [] }

test('3783: læsefejl uden tidligere log viser fejl og Hent igen, ikke en evig hentning', async t => {
  const html = renderToStaticMarkup(h(KostIDag, { athleteId, date, tracker: { subscribe: sub, snapshot: () => fejl },
    controller: { subscribe: sub, snapshot: () => plan, load() {} }, weight: {}, client: null }))
  assert.doesNotMatch(html, /Henter dagens kost/)
  assert.match(html, /Kostloggen kunne ikke hentes/)
  assert.match(html, /role="alert"/)

  const f = hostFixture(); t.after(() => f.restore())
  let loads = 0
  const root = createRoot(f.host)
  await act(async () => root.render(h(KostIDag, { athleteId, date, tracker: { subscribe: sub, snapshot: () => fejl, load() { loads++ } },
    controller: { subscribe: sub, snapshot: () => plan, load() {} }, weight: {}, client: null })))
  const knap = button(f.host, 'Hent igen')
  assert.ok(knap, 'Hent igen findes på kortet')
  await act(async () => propsOf(knap).onClick())
  assert.equal(loads, 1)
  await act(async () => root.unmount())
})

test('3783: under en almindelig hentning og for en anden dag vises stadig pladsholderen', () => {
  for (const snapshot of [{ ...fejl, phase: 'loading' }, { ...fejl, date: '2026-12-09' }]) {
    const html = renderToStaticMarkup(h(KostIDag, { athleteId, date, tracker: { subscribe: sub, snapshot: () => snapshot },
      controller: { subscribe: sub, snapshot: () => plan, load() {} }, weight: {}, client: null }))
    assert.match(html, /Henter dagens kost/)
    assert.doesNotMatch(html, /Hent igen/)
  }
})
