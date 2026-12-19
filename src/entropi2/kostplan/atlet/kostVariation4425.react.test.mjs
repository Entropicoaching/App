// Ordre 4425: på Kost "I dag" tilpasser atleten dagen med højst 2 tryk pr. handling (Tilpas + handlingen); resten af dagen
// skaleres i gram, afvigelsen gemmes som dagens afvigelse, og coachens plan er uændret. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import Entropi2Kost from '../../Entropi2Kost.mjs'
import { fixture, athleteId, date } from './daySession.fixture.mjs'
import { all, propsOf, tick, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'

const skjult = n => n.hidden === true || n.getAttribute?.('hidden') != null || /display:\s*none/.test(n.getAttribute?.('style') ?? '')
const synlig = (node, host) => { for (let n = node; n && n !== host; n = n.parentElement) if (skjult(n)) return false; return true }

async function mount(t) {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(date + 'T10:00:00+01:00') })
  const f = fixture({ lunchName: 'Kl. 20:00 · Aftensnack', tredjeMaaltid: true }); f.approve()
  const dom = hostFixture(), root = createRoot(dom.host)
  dom.globals({ localStorage: f.storage })
  t.after(async () => { await act(async () => { root.unmount(); await tick() }); dom.restore() })
  const props = { enabled: true, athlete: { id: athleteId, kcal_target: 2600, protein_target: 160 }, date, client: f.client, foods: [],
    weightLogs: [], weightInput: '', onWeightInput() {}, async logWeight() {}, currentDay: () => date }
  await act(async () => { root.render(h(StrictMode, null, h(Entropi2Kost, props))); for (let i = 0; i < 10; i++) await tick() })
  const synlige = sel => all(dom.host, sel).filter(n => synlig(n, dom.host))
  const tryk = async node => act(async () => { propsOf(node).onClick(); for (let i = 0; i < 6; i++) await tick() })
  return { f, dom, synlige, tryk }
}

test('4425: spiste ude til aftensmad med 2 tryk; resten af dagen skaleres i gram og afvigelsen gemmes', async t => {
  const r = await mount(t)
  const knapper = r.synlige('[data-tilpas-knap]')
  assert.equal(knapper.length, 3, 'Tilpas på hvert åbent måltid')
  const gramFoer = r.synlige('[data-i-dag-maaltid]').map(n => n.textContent)
  // Tryk 1: Tilpas aftensmad. Tryk 2: Spiste ude, normal.
  await r.tryk(knapper[0])
  const panel = r.synlige('[data-tilpas-panel]')
  assert.equal(panel.length, 1)
  for (const sel of ['ude-lille', 'ude-normal', 'ude-stor', 'spring', 'saml', 'flyt-senere']) assert.equal(r.synlige(`[data-tilpas="${sel}"]`).length, 1, sel)
  assert.ok(r.synlige('[data-tilpas]').filter(n => n.getAttribute('data-tilpas').startsWith('vare-')).length >= 4, 'varer fra listen')
  await r.tryk(r.synlige('[data-tilpas="ude-normal"]')[0])
  assert.equal(r.synlige('[data-tilpas-panel]').length, 0, 'panelet lukker efter handlingen')
  const efter = r.synlige('[data-i-dag-maaltid]')
  assert.match(efter[0].textContent, /Spist ude \(normal\)/)
  assert.match(efter[0].textContent, /ca\. \d+ kcal/)
  // Én kort linje: enten er resten rettet til, eller det siges kort, hvad der mangler (her kun to små måltider tilbage).
  assert.match(r.synlige('[data-variation-besked]')[0]?.textContent ?? '', /^(Resten af dagen er rettet til, så du stadig rammer dagens kcal og protein\.|Du mangler ca\. \d+ g protein, fx skyr til aften\.)$/)
  assert.notDeepEqual(efter.slice(1).map(n => n.textContent), gramFoer.slice(1), 'resten af dagen har nye gram')
  // Gemt som dagens afvigelse på telefonen (tabellen findes ikke i prøveklienten).
  const gemt = JSON.parse(r.f.storage.getItem(`entropi2:kost:afvigelser:4425:${athleteId}:${date}`))
  assert.deepEqual(gemt.map(x => [x.type, x.skoen]), [['ude', 'normal']])
  // Som planlagt igen: 2 tryk, og dagen er planen.
  await r.tryk(r.synlige('[data-tilpas-knap]')[0])
  await r.tryk(r.synlige('[data-tilpas="fortryd"]')[0])
  assert.deepEqual(r.synlige('[data-i-dag-maaltid]').map(n => n.textContent), gramFoer)
})
