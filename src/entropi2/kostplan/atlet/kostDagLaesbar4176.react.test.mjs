import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import Entropi2Kost from '../../Entropi2Kost.mjs'
import { UgeOverblikView } from './UgeOverblik.mjs'
import { ugeDatoer, bygUge } from './ugeOverblikModel.mjs'
import * as model from './kostIDagModel.mjs'
import SelectedFoodEvidence from '../coach/SelectedFoodEvidence.mjs'
import { fixture, athleteId, date } from './daySession.fixture.mjs'
import { all, propsOf, tick, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'

// 4176 (4173 punkt 3, 5, 6; Marc 13. dec.: ugens måltider "skal være nemmere at tjekke"). Syntetisk atlet.

// 1: hovedlinjen i Kost i dag brød midt i "58 / af 73 g protein" ved 390 px. Nu er hver del en ubrydelig bid;
// linjen må kun brydes mellem bidderne (ved " · " og før "(mål ...)"), og teksten er uændret.
test('4176: statuslinjen deles i bidder, så tal og enhed aldrig skilles', () => {
  const linje = 'I dag 867 af 2.600 kcal · 58 af 73 g protein (gemmer) (mål 160 g) · kan være forældet'
  assert.equal(typeof model.statusBidder, 'function')
  const dele = model.statusBidder(linje)
  assert.equal(dele.join(''), linje)
  assert.deepEqual(dele.filter((_, i) => i % 2 === 0), ['I dag 867 af 2.600 kcal', '58 af 73 g protein', '(gemmer)', '(mål 160 g)', 'kan være forældet'])
  assert.deepEqual(model.statusBidder('Henter dagens tal…'), ['Henter dagens tal…'])
})

test('4176: Kost i dag tegner hovedlinjen som bidder med white-space nowrap', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(date + 'T12:00:00+01:00') })
  const f = fixture(); f.approve()
  const client = { from(table) { const q = f.client.from(table); if (!q.gte) q.gte = () => q; if (!q.upsert) q.upsert = async () => ({ data: null, error: null }); return q } }
  const dom = hostFixture(), root = createRoot(dom.host)
  dom.globals({ localStorage: f.storage })
  t.after(async () => { try { await act(async () => { root.unmount(); await tick() }) } finally { dom.restore() } })
  const props = { enabled: true, athlete: { id: athleteId, kcal_target: 2600, protein_target: 160 }, date, client, foods: [],
    weightLogs: [], weightInput: '', onWeightInput() {}, async logWeight() {}, currentDay: () => date }
  await act(async () => { root.render(h(StrictMode, null, h(Entropi2Kost, props))); for (let i = 0; i < 12; i++) await tick() })
  const tal = all(dom.host, '[data-kost-i-dag-tal]')
  assert.equal(tal.length, 1)
  assert.match(tal[0].textContent, /g protein/)
  const bidder = all(tal[0], '[data-tal-bid]')
  assert.ok(bidder.length >= 2, 'kcal og protein er hver sin bid')
  for (const bid of bidder) assert.equal(propsOf(bid).style?.whiteSpace, 'nowrap')
  assert.ok(bidder.some(b => /^\d[\d.]* af [\d.]+ g protein$/.test(b.textContent)), 'proteintallet og "af" står i samme bid')
})

// 2: ugeoversigten viste fanen Aftensmad, selvom planen ikke har aftensmad. Kun faner (og kolonner) for planens måltider.
const food = (id, name, grams) => ({ id, name, grams })
const udenAften = ugeDatoer('2026-11-05').map(d => ({ date: d, meals: [
  { id: d + 'm', name: 'Kl. 08:00 · Morgenmad', foods: [food('a', 'Skyr', 200)] },
  { id: d + 'f', name: 'Kl. 12:00 · Frokost', foods: [food('b', 'Rugbrød', 120)] }] }))
async function mount(t, el) {
  const dom = hostFixture(), root = createRoot(dom.host)
  t.after(async () => { await act(async () => { root.unmount(); await tick() }); dom.restore() })
  await act(async () => { root.render(el); await tick() })
  return dom
}
const tabsOf = host => all(host, 'button').filter(n => n.getAttribute('role') === 'tab')

test('4176: uden aftensmad i planen vises ingen Aftensmad-fane, og efter kl. 14 vælges Frokost', async t => {
  const ui = await mount(t, h(UgeOverblikView, { raekker: bygUge(udenAften), today: '2026-11-05', bred: false, hour: 16 }))
  const tabs = tabsOf(ui.host)
  assert.deepEqual(tabs.map(n => n.textContent), ['Morgenmad', 'Frokost'])
  assert.deepEqual(tabs.map(n => n.getAttribute('aria-selected')), ['false', 'true'])
  assert.deepEqual(all(ui.host, 'button').filter(n => n.getAttribute('data-ret') !== null).map(n => n.textContent), Array(7).fill('Rugbrød'))
})

test('4176: bred visning viser kun kolonner for planens måltider', async t => {
  const ui = await mount(t, h(UgeOverblikView, { raekker: bygUge(udenAften), today: '2026-11-05', bred: true, hour: 9 }))
  assert.deepEqual(all(ui.host, 'thead th').filter(n => n.getAttribute('data-mikro-del') === null).map(n => n.textContent), ['Dag', 'Morgenmad', 'Frokost'])
})

// 3: "Ukendt – mangler data" skrives uden tankestreg.
test('4176: ukendte næringsværdier skrives "Ukendt, mangler data" uden tankestreg', () => {
  const html = renderToStaticMarkup(h(SelectedFoodEvidence, { foods: [{ id: 'syntetisk-1', name: 'Syntetisk vare' }], foodId: 'syntetisk-1', ingredientNumber: 1, mealNumber: 1 }))
  assert.match(html, /Ukendt, mangler data/)
  assert.doesNotMatch(html, /Ukendt – mangler data/)
})
