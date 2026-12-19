// 4241 (Marc 15. dec.: "alt det første over er stadig lidt forvirrende i sær når den samme ting opstår 2 gnge ... det skal være iniativt").
// Over Ugen står højst ét kompakt kort: dagens spist af mål og næste måltid med ét tryk ind i Ugens måltid; loggen er bag ét tryk.
// Ingen oplysning står to gange over Ugen, og Ugen gentager ikke dagens tal. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import Entropi2Kost from '../../Entropi2Kost.mjs'
import { UgeOverblikView } from './UgeOverblik.mjs'
import { ugeDatoer, bygUge } from './ugeOverblikModel.mjs'
import * as signal from './seUgenSignal.mjs'
import { fixture, athleteId, date } from './daySession.fixture.mjs'
import { all, propsOf, tick, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'

// Synlig: hverken elementet eller en forælder er skjult (hidden eller display none).
const skjult = n => n.hidden === true || n.getAttribute?.('hidden') != null || /display:\s*none/.test(n.getAttribute?.('style') ?? '')
const synlig = (node, host) => { for (let n = node; n && n !== host; n = n.parentElement) if (skjult(n)) return false; return true }
const inde = (node, ydre) => { for (let n = node; n; n = n.parentElement) if (n === ydre) return true; return false }

async function mount(t) {
  if (!t.mockedDate) { t.mock.timers.enable({ apis: ['Date'], now: new Date(date + 'T12:00:00+01:00') }); t.mockedDate = true }
  const f = fixture(); f.approve()
  const dom = hostFixture(), root = createRoot(dom.host)
  dom.globals({ localStorage: f.storage })
  t.after(async () => { await act(async () => { root.unmount(); await tick() }); dom.restore() })
  const props = { enabled: true, athlete: { id: athleteId, kcal_target: 2600, protein_target: 160 }, date, client: f.client, foods: [],
    weightLogs: [], weightInput: '', onWeightInput() {}, async logWeight() {}, currentDay: () => date }
  await act(async () => { root.render(h(StrictMode, null, h(Entropi2Kost, props))); for (let i = 0; i < 10; i++) await tick() })
  const card = () => all(dom.host, 'section').find(n => n.getAttribute('aria-label') === 'Kost i dag')
  const synlige = (selector = '*') => all(card(), selector).filter(n => synlig(n, card()))
  return { dom, card, synlige }
}

test('4241/4418: Kost i dag er ét kompakt kort: dagens tal én gang, dagens måltider og én knap til loggen', async t => {
  const r = await mount(t)
  assert.ok(r.card(), 'Kost i dag findes')
  const tekster = r.synlige('p, small, button, h2, h3, input, summary').map(n => n.textContent.trim())
  // Dagens spist af mål står én gang; "mangler" (samme tal) står ikke ved siden af.
  assert.equal(tekster.filter(x => /\d+ af [\d.]+ kcal/.test(x)).length, 1, tekster.join(' | '))
  assert.equal(r.synlige('[data-kost-i-dag-mangler]').length, 0, 'mangler-linjen gentager dagens tal')
  // Ingen knap, der peger på Ugen lige nedenfor, og ingen planmåltider som egen liste over Ugen.
  assert.equal(r.synlige('[data-kost-se-ugen]').length, 0, 'knappen Ugens måltider')
  assert.ok(!tekster.some(x => / som planlagt$/.test(x)), 'planmåltiderne står kun i Ugen: ' + tekster.join(' | '))
  assert.ok(!tekster.some(x => /ovenfor/i.test(x)))
  // 4418: Næste-knappen er afløst af dagens måltider selv (ét tryk = spist); se kostSkaerm4418.
  assert.equal(r.synlige('[data-kost-naeste]').length, 0, 'ingen Næste-knap')
  const maaltider = r.synlige('[data-i-dag-maaltid]')
  assert.ok(maaltider.length > 0, 'dagens måltider')
  // Loggen (vægt, nyt måltid) er bag ét tryk, monteret men skjult.
  assert.equal(r.synlige('input').length, 0, 'ingen felter over Ugen før tryk')
  const log = r.synlige('[data-kost-log-knap]')
  assert.equal(log.length, 1)
  assert.equal(log[0].textContent, 'Log mad eller vægt i dag')
  // 4418: ud over måltiderne kun Indkøb, Ugen og loggen. 4425: plus højst én "Tilpas" pr. måltid (variation på dagen).
  const tilpas = r.synlige('[data-tilpas-knap]')
  assert.ok(tilpas.length <= maaltider.length, 'højst én Tilpas pr. måltid')
  assert.ok(r.synlige('button, input').length - tilpas.length <= maaltider.length + 3, 'højst måltiderne og tre knapper i kortet: ' + r.synlige('button, input').map(n => n.textContent).join(' | '))
  await act(async () => { propsOf(log[0]).onClick(); await tick() })
  assert.ok(r.synlige('input').some(n => n.getAttribute('aria-label') === 'Nyt måltid'), 'Nyt måltid efter ét tryk')
  assert.equal(r.synlige('[data-kost-log-knap]')[0].textContent, 'Luk log for i dag')
})

test('4241: højst ét kort over Ugen i Kost', async t => {
  const r = await mount(t)
  const sektioner = all(r.dom.host, 'section'), ugen = sektioner.find(n => n.getAttribute('data-uge-overblik') != null)
  const over = ugen ? sektioner.slice(0, sektioner.indexOf(ugen)) : sektioner
  const kort = over.filter(n => synlig(n, r.dom.host) && !(ugen && inde(n, ugen)))
  assert.ok(kort.length <= 1, kort.map(n => n.getAttribute('aria-label')).join(', '))
})

const food = (id, name, grams) => ({ id, name, grams, kcal: 2 * grams, protein: grams / 10 })
const dag = d => ({ date: d, meals: [{ id: d + 'a', name: 'Morgenmad', foods: [food('b', 'Havregryn', 80)] }, { id: d + 'c', name: 'Aftensmad', foods: [food('d', 'Ris', 200)] }] })
const today = '2026-12-07'
const raekker = bygUge(ugeDatoer(today).map(dag))

async function mountUge(t, props) {
  const dom = hostFixture(), root = createRoot(dom.host)
  t.after(async () => { await act(async () => { root.unmount(); await tick() }); dom.restore() })
  await act(async () => { root.render(h(UgeOverblikView, { raekker, today, bred: false, hour: 8, dage: true, rul: () => {}, ...props })); await tick() })
  return dom
}

test('4241: Ugen gentager ikke dagens spist af mål, når Kost i dag står over den; andre dage viser planen', async t => {
  const dom = await mountUge(t, { iDagOverUgen: true })
  assert.equal(all(dom.host, '[data-dag-sum]').length, 0, 'dagens tal står allerede i Kost i dag')
  const tir = all(dom.host, '[data-uge-dage] button').find(n => n.textContent.includes('8'))
  await act(async () => { propsOf(tir).onClick(); await tick() })
  assert.equal(all(dom.host, '[data-dag-sum]').length, 1, 'en anden dag viser sin plan')
})

test('4241: næste måltid åbner dagens måltid i Ugens måltid med ét tryk', async t => {
  assert.equal(typeof signal.aabnIUgen, 'function', 'aabnIUgen findes')
  assert.equal(signal.aabnIUgen('ingen', { querySelector: () => null }), false, 'uden Ugen sker intet')
  const dom = await mountUge(t, {})
  await act(async () => { assert.equal(signal.aabnIUgen(today + 'c', { querySelector: () => null }), true); await tick() })
  assert.equal(all(dom.host, `[data-maaltid-dybde="${today}c"]`).length, 1)
})
