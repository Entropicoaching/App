// 4418 (Marc 18. dec.: "kost interfasen og generelt hele elementet er stadig ikke perfekt, den forvirrer"; 15. dec.: "forvent ikke altid
// brugeren sætter sig og læser alt i kronologisk rækkefølge, det skal være intuitivt"). Øverst på Kost står "I dag": dagens måltider i
// tidsrækkefølge med klokkeslæt, varer i gram, kcal og protein; ét tryk på et måltid logger det som spist; under dem et lille dagstal og
// Indkøb og Ugen som to knapper. Intet over måltiderne, ingen tekst to gange, Ugen først efter tryk. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import Entropi2Kost from '../../Entropi2Kost.mjs'
import { iTidsraekkefoelge, iDagRaekker, navnetsTid, nuId } from './iDag4418.mjs'
import { fixture, athleteId, date } from './daySession.fixture.mjs'
import { all, propsOf, tick, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'

const skjult = n => n.hidden === true || n.getAttribute?.('hidden') != null || /display:\s*none/.test(n.getAttribute?.('style') ?? '')
const synlig = (node, host) => { for (let n = node; n && n !== host; n = n.parentElement) if (skjult(n)) return false; return true }
// Elementer i dokumentrækkefølge (dybde først).
const orden = (n, ud = []) => { ud.push(n); for (const c of Array.from(n.children ?? [])) orden(c, ud); return ud }
const foer = (host, a, b) => { const liste = orden(host); return liste.indexOf(a) > -1 && liste.indexOf(a) < liste.indexOf(b) }

test('4418: klokkeslæt fra navnet eller typen, mellemmåltid uden tid midt mellem naboerne, sorteret efter tid', () => {
  assert.equal(navnetsTid('Kl. 09:30 · Mellemmåltid'), 9 * 60 + 30)
  assert.equal(navnetsTid('Morgenmad'), 7 * 60)
  assert.equal(navnetsTid('Aftensmad'), 18 * 60 + 30)
  assert.equal(navnetsTid('Aftensnack'), 21 * 60)
  assert.equal(navnetsTid('Mellemmåltid 1'), null)
  const meals = [{ id: 'm', name: 'Morgenmad' }, { id: 'f', name: 'Frokost' }, { id: 'k', name: 'Kl. 09:30 · Mellemmåltid' },
    { id: 'x', name: 'Mellemmåltid 2' }, { id: 'a', name: 'Aftensmad' }]
  const ud = iTidsraekkefoelge(meals)
  assert.deepEqual(ud.map(x => x.meal.id), ['m', 'k', 'f', 'x', 'a'])
  assert.deepEqual(ud.map(x => x.tid), ['07:00', '09:30', '12:00', '14:00', '18:30'])
})

test('4418: en række viser klokkeslæt, varer i gram og kcal og protein; retten gentages ikke, når den kun er varernes navne', () => {
  const [r] = iDagRaekker([{ id: 'f', name: 'Frokost', foods: [{ name: 'Rugbrød', grams: 120 }, { name: 'Æble', grams: 60 }], values: { kcal: 294.4, protein: 9.2 } }])
  assert.equal(r.overskrift, 'kl. 12:00 · Frokost')
  assert.equal(r.ret, null)
  assert.equal(r.varer, 'Rugbrød 120 g · Æble 60 g')
  assert.equal(r.tal, '294 kcal · 9 g protein')
})

test('4418 brugertest: Spis nu er det første uspiste måltid, hvis tid højst er 90 minutter passeret', () => {
  const r = iDagRaekker([{ id: 'm', name: 'Morgenmad' }, { id: 'k', name: 'Kl. 09:30 · Mellemmåltid' }, { id: 'f', name: 'Frokost' }, { id: 'a', name: 'Aftensmad' }],
    { spist: meal => meal.id === 'f' })
  assert.equal(nuId(r, 10 * 60), 'k', 'kl. 10: skyr kl. 09:30, morgenmaden er passeret')
  assert.equal(nuId(r, 8 * 60), 'm')
  assert.equal(nuId(r, 13 * 60), 'a', 'frokosten er spist')
  assert.equal(nuId(r, 23 * 60), 'a', 'efter sidste tid: det sidste uspiste')
  assert.equal(nuId(r, null), 'm', 'en anden dag: det første uspiste')
  assert.equal(nuId(iDagRaekker([{ id: 'x', name: 'Frokost' }], { spist: () => true }), 600), null)
})

async function mount(t, options = { lunchName: 'Kl. 20:00 · Aftensnack', tredjeMaaltid: true }) {
  if (!t.mockedDate) { t.mock.timers.enable({ apis: ['Date'], now: new Date(date + 'T10:00:00+01:00') }); t.mockedDate = true }
  const f = fixture(options); f.approve()
  const dom = hostFixture(), root = createRoot(dom.host)
  dom.globals({ localStorage: f.storage })
  t.after(async () => { await act(async () => { root.unmount(); await tick() }); dom.restore() })
  const props = { enabled: true, athlete: { id: athleteId, kcal_target: 2600, protein_target: 160 }, date, client: f.client, foods: [],
    weightLogs: [], weightInput: '', onWeightInput() {}, async logWeight() {}, currentDay: () => date }
  await act(async () => { root.render(h(StrictMode, null, h(Entropi2Kost, props))); for (let i = 0; i < 10; i++) await tick() })
  const card = () => all(dom.host, 'section').find(n => n.getAttribute('data-kost-i-dag') != null)
  const synlige = (selector = '*', i = card()) => all(i, selector).filter(n => synlig(n, dom.host))
  return { dom, card, synlige }
}

test('4418: I dag står øverst med dagens måltider i tidsrækkefølge; intet over dem', async t => {
  const r = await mount(t)
  const card = r.card()
  assert.ok(card, 'kortet findes')
  assert.equal(r.synlige('h2')[0]?.textContent, 'I dag')
  const maaltider = r.synlige('[data-i-dag-maaltid]')
  assert.equal(maaltider.length, 3, 'alle tre planmåltider')
  // Planens rækkefølge er Aftensnack kl. 20, Aftensmad, Mellemmåltid; tidens er Aftensmad 18:30, Aftensnack 20:00, Mellemmåltid 20:30.
  assert.deepEqual(maaltider.map(n => n.getAttribute('data-tid')), ['18:30', '20:00', '20:30'])
  for (const n of maaltider) {
    assert.equal(n.tagName, 'BUTTON')
    assert.match(n.textContent, /^kl\. \d\d:\d\d/)
    assert.match(n.textContent, /\d+ g/)
    assert.match(n.textContent, /kcal · [\d,]+ g protein/)
  }
  // Intet synligt i kortet før det første måltid ud over overskriften.
  const foerste = maaltider[0]
  const over = r.synlige('p, button, small, input, summary, h3').filter(n => foer(r.dom.host, n, foerste) && !n.contains(foerste))
  assert.deepEqual(over.map(n => n.textContent), [])
  // Kl. 10 er dagens næste måltid Aftensmad kl. 18:30; det har mærket Spis nu, og kun det.
  assert.deepEqual(r.synlige('[data-i-dag-nu]').map(n => n.getAttribute('data-tid')), ['18:30'])
  assert.match(r.synlige('[data-i-dag-nu]')[0].textContent, /Spis nu/)
  // Ingen Næste-knap, ingen Vej dig, ingen mangler-linje, ingen Alt som planlagt.
  for (const sel of ['[data-kost-naeste]', '[data-kost-vej-dig]', '[data-kost-i-dag-mangler]']) assert.equal(r.synlige(sel).length, 0, sel)
})

test('4418: dagstal under måltiderne, så Indkøb og Ugen som to knapper; Ugen vises først efter tryk; ingen tekst to gange', async t => {
  const r = await mount(t)
  const maaltider = r.synlige('[data-i-dag-maaltid]')
  const tal = r.synlige('[data-i-dag-tal]')
  assert.equal(tal.length, 1)
  assert.match(tal[0].textContent, /^0 af [\d.]+ kcal\s*·\s*0 af [\d.]+ g protein$/)
  assert.ok(foer(r.dom.host, maaltider.at(-1), tal[0]), 'dagstallet står under måltiderne')
  const knapper = r.synlige('[data-kost-knapper]')
  assert.equal(knapper.length, 1)
  assert.ok(foer(r.dom.host, tal[0], knapper[0]), 'knapperne står under dagstallet')
  const ugeKnap = r.synlige('[data-kost-ugen-knap]', knapper[0])
  assert.equal(ugeKnap.length, 1)
  assert.equal(ugeKnap[0].textContent, 'Ugen')
  assert.equal(all(r.dom.host, '[data-uge-overblik]').filter(n => synlig(n, r.dom.host)).length, 0, 'Ugen er lukket')
  // Ingen synlig tekst står to gange i Kost.
  const tekster = all(r.dom.host, 'p, button, span, h2, h3, small, summary').filter(n => synlig(n, r.dom.host) && n.children.length === 0)
    .map(n => n.textContent.trim()).filter(x => /[a-zæøå]/i.test(x) && x.length >= 6)
  const dubletter = tekster.filter((x, i) => tekster.indexOf(x) !== i)
  assert.deepEqual(dubletter, [])
  await act(async () => { propsOf(ugeKnap[0]).onClick(); for (let i = 0; i < 5; i++) await tick() })
  assert.equal(all(r.dom.host, '[data-uge-overblik]').filter(n => synlig(n, r.dom.host)).length, 1, 'Ugen efter ét tryk')
  assert.equal(r.synlige('[data-kost-ugen-knap]')[0].textContent, 'Luk Ugen')
})

test('4418: ét tryk på et måltid logger det som spist', async t => {
  const r = await mount(t)
  const knap = r.synlige('[data-i-dag-maaltid]')[0]
  const id = knap.getAttribute('data-i-dag-maaltid')
  assert.equal(knap.getAttribute('data-i-dag-spist'), null)
  await act(async () => { propsOf(knap).onClick(); for (let i = 0; i < 20; i++) await tick() })
  const efter = all(r.dom.host, `[data-i-dag-maaltid="${id}"]`)[0]
  assert.notEqual(efter.getAttribute('data-i-dag-spist'), null, 'måltidet står som spist')
  assert.match(efter.textContent, /Spist/)
  assert.doesNotMatch(r.synlige('[data-i-dag-tal]')[0].textContent, /^0 af/, 'dagstallet tæller måltidet med')
})

test('4418: uden plan i dag står I dag med én kort linje, dagstal og knapperne', async t => {
  if (!t.mockedDate) { t.mock.timers.enable({ apis: ['Date'], now: new Date(date + 'T10:00:00+01:00') }); t.mockedDate = true }
  const f = fixture()
  const dom = hostFixture(), root = createRoot(dom.host)
  dom.globals({ localStorage: f.storage })
  t.after(async () => { await act(async () => { root.unmount(); await tick() }); dom.restore() })
  await act(async () => { root.render(h(Entropi2Kost, { enabled: true, athlete: { id: athleteId, kcal_target: 2600, protein_target: 160 }, date, client: f.client, foods: [],
    weightLogs: [], weightInput: '', onWeightInput() {}, async logWeight() {}, currentDay: () => date })); for (let i = 0; i < 10; i++) await tick() })
  const card = all(dom.host, 'section').find(n => n.getAttribute('data-kost-i-dag') != null)
  const synlige = sel => all(card, sel).filter(n => synlig(n, dom.host))
  assert.equal(synlige('h2')[0]?.textContent, 'I dag')
  assert.equal(synlige('[data-i-dag-maaltid]').length, 0)
  assert.equal(synlige('[data-kost-ingen-plan]')[0]?.textContent, 'Ingen kostplan i dag.')
  assert.equal(synlige('[data-i-dag-tal]').length, 1)
  assert.equal(synlige('input').length, 0, 'loggen er bag én knap')
})
