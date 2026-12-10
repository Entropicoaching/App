import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import KostvaneCheckin from './KostvaneCheckin.mjs'
import { kostvane } from './kostvaneModel.mjs'
import { propsOf, tick, button, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'

// 3817 (3747 punkt 3): kold start uden net; kostloggen fejler, og "Dagens kostvane" stod på "Henter din kostlog…" for evigt.
// Kortet skal sige fejlen og kunne hente igen. Kun syntetiske data.
const athleteId = 'syntetisk-atlet-3817', date = '2026-12-10'
const sub = () => () => {}
const fejl = { athleteId, date, phase: 'load-error', loaded: false, message: 'Kostloggen kunne ikke hentes. Prøv igen.' }

test('3817: kostvane-modellen skelner læsefejl fra hentning', () => {
  assert.equal(kostvane(fejl).phase, 'load-error')
  assert.equal(kostvane({ ...fejl, phase: 'loading' }).phase, 'loading')
})

test('3817: læsefejl viser dansk fejltekst og Hent igen, ikke en evig hentning', async t => {
  const html = renderToStaticMarkup(h(KostvaneCheckin, { athleteId, date, storage: null, tracker: { subscribe: sub, snapshot: () => fejl } }))
  assert.doesNotMatch(html, /Henter din kostlog/)
  assert.match(html, /Kostloggen kunne ikke hentes/)
  assert.match(html, /role="alert"/)

  const dom = hostFixture(), root = createRoot(dom.host)
  dom.globals({ localStorage: { getItem: () => null, setItem() {} } })
  t.after(async () => { try { await act(async () => { root.unmount(); await tick() }) } finally { dom.restore() } })
  let loads = 0
  await act(async () => { root.render(h(KostvaneCheckin, { athleteId, date, storage: null, tracker: { subscribe: sub, snapshot: () => fejl, load() { loads++ } } })); await tick() })
  const knap = button(dom.host, 'Hent igen')
  assert.ok(knap, 'Hent igen findes på kortet')
  await act(async () => { propsOf(knap).onClick(); await tick() })
  assert.equal(loads, 1)
})

test('3817: under en almindelig hentning vises stadig pladsholderen', () => {
  const html = renderToStaticMarkup(h(KostvaneCheckin, { athleteId, date, storage: null, tracker: { subscribe: sub, snapshot: () => ({ ...fejl, phase: 'loading' }) } }))
  assert.match(html, /Henter din kostlog/)
  assert.doesNotMatch(html, /Hent igen/)
})
