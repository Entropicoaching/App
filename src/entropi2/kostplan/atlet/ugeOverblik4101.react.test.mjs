// 4101 (Marc 13. dec.): ugens måltider på ét blik; aftensmad som liste, fanevalg, i dag fremhævet, tryk åbner opskrift. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import UgeOverblik, { UgeOverblikView } from './UgeOverblik.mjs'
import { ugeDatoer, bygUge, maaltidsType, rettensNavn, startFane, readUge } from './ugeOverblikModel.mjs'
import { fixture, athleteId, date } from './daySession.fixture.mjs'
import { all, propsOf, tick, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'
import { HUSSTAND_OPSKRIFTER } from '../husstand/opskrifter.mjs'

const recipe = HUSSTAND_OPSKRIFTER[0]
const food = (id, name, grams) => ({ id, name, grams })
const dag = (d, aften, opskriftId) => ({ date: d, meals: [
  { id: d + 'm', name: 'Kl. 08:00 · Morgenmad', foods: [food('a', 'Skyr', 200)] },
  { id: d + 'a', name: 'Kl. 18:30 · Aftensmad', ...(opskriftId ? { opskriftId } : {}), foods: [food('b', aften, 300)] }] })
const uge = ugeDatoer('2026-11-05').map((d, i) => dag(d, 'Ret ' + (i + 1), i === 2 ? recipe.id : null))

// 4163: ugens vitaminer har sin egen tabel; kun ugetabellens rækker tælles her.
const ugeRaekker = host => all(host, 'tbody tr').filter(r => r.getAttribute('data-mikro-del') === null)

test('ugen er mandag til søndag og måltider får type og rettens navn', () => {
  assert.deepEqual(ugeDatoer('2026-11-05'), ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08'])
  assert.deepEqual(ugeDatoer('2026-11-08')[0], '2026-11-02')
  assert.deepEqual(ugeDatoer('ugyldig'), [])
  assert.equal(maaltidsType('Kl. 18:30 · Aftensmad'), 'aften')
  assert.equal(maaltidsType('Aftenmåltid'), 'aften')
  assert.equal(maaltidsType('Efter træning & restitution'), 'mellem')
  assert.equal(maaltidsType('Kl. 18:30 · Kyllingeskål'), 'aften')
  assert.equal(maaltidsType('Kyllingeskål'), 'mellem')
  assert.equal(rettensNavn({ name: 'Kl. 18:30 · Aftensmad', foods: [food('x', 'Laks', 1), food('y', 'Ris', 1), food('z', 'Salat', 1)] }), 'Laks og Ris')
  assert.equal(rettensNavn({ name: 'Kl. 18:30 · Kyllingeskål', foods: [] }), 'Kyllingeskål')
  assert.equal(rettensNavn({ name: 'Frokost', opskriftId: recipe.id }), recipe.name)
  assert.equal(startFane(15), 'aften'); assert.equal(startFane(14), 'aften'); assert.equal(startFane(8), 'morgen'); assert.equal(startFane(12), 'frokost')
  assert.deepEqual(bygUge(uge).map(r => r.celler.aften.length), [1, 1, 1, 1, 1, 1, 1])
})

test('readUge læser planen pr. dag fra den eksisterende læsevej uden skrivning', async () => {
  const f = fixture({ tredjeMaaltid: true }); f.approve()
  const raekker = await readUge({ client: f.client, athleteId, today: date })
  assert.equal(raekker.length, 7)
  assert.deepEqual(raekker.map(r => r.celler.aften.length), [0, 0, 0, 1, 1, 1, 1])
  assert.equal(raekker[3].celler.mellem.length, 1)
  assert.equal(f.plan.writes().length + f.rows.length + f.writes.length, 0)
  assert.equal(await readUge({ client: {}, athleteId, today: date }), null)
})

async function mount(t, el) {
  const dom = hostFixture(), root = createRoot(dom.host)
  t.after(async () => { await act(async () => { root.unmount(); await tick() }); dom.restore() })
  await act(async () => { root.render(el); await tick() })
  return dom
}
const tabsOf = host => all(host, 'button').filter(n => n.getAttribute('role') === 'tab')
const retter = host => all(host, 'button').filter(n => n.getAttribute('data-ret') !== null)
const click = (node) => act(async () => { await propsOf(node).onClick(); await tick() })

test('telefon: faner, aftensmad fra start efter kl. 14, 7 aftensmåltider i rækkefølge, i dag fremhævet, tryk åbner opskrift', async t => {
  const raekker = bygUge(uge)
  const ui = await mount(t, h(UgeOverblikView, { raekker, today: '2026-11-05', bred: false, hour: 16 }))
  const tabs = tabsOf(ui.host)
  assert.deepEqual(tabs.map(n => n.textContent), ['Morgenmad', 'Frokost', 'Aftensmad', 'Mellemmåltid'])
  assert.deepEqual(tabs.map(n => n.getAttribute('aria-selected')), ['false', 'false', 'true', 'false'])
  const rows = ugeRaekker(ui.host)
  assert.equal(rows.length, 7)
  assert.deepEqual(rows.map(r => r.getAttribute('data-dag')), ugeDatoer('2026-11-05'))
  assert.deepEqual(retter(ui.host).map(n => n.textContent), ['Ret 1', 'Ret 2', recipe.name, 'Ret 4', 'Ret 5', 'Ret 6', 'Ret 7'])
  assert.deepEqual(rows.map(r => r.getAttribute('aria-current')), [null, null, null, 'date', null, null, null])
  assert.equal(all(ui.host, 'table')[0].getAttribute('role'), null)
  // faneskift
  await click(tabs[0])
  assert.deepEqual(retter(ui.host).map(n => n.textContent), Array(7).fill('Skyr'))
  await click(tabsOf(ui.host)[2])
  // tryk på en ret med opskrift åbner "Se opskrift"
  const detaljer = () => all(ui.host, 'details').filter(n => n.getAttribute('data-mikro') === null)
  assert.equal(detaljer().length, 0)
  await click(retter(ui.host)[2])
  const opened = detaljer()
  assert.equal(opened.length, 1); assert.equal(opened[0].getAttribute('data-opskrift'), recipe.id)
  assert.equal(all(opened[0], 'summary')[0].textContent, 'Se opskrift')
  assert.equal(opened[0].getAttribute('open') !== null, true)
  // ret uden opskrift viser planens gram i stedet
  await click(retter(ui.host)[0])
  assert.match(all(ui.host, 'div').find(n => n.getAttribute('data-valgt-ret') !== null).textContent, /Ret 1.*300 g/)
})

test('start før kl. 14 vælger ikke aftensmad', async t => {
  const raekker = bygUge(uge)
  const ui = await mount(t, h(UgeOverblikView, { raekker, today: '2026-11-05', bred: false, hour: 9 }))
  assert.equal(tabsOf(ui.host).find(n => n.getAttribute('aria-selected') === 'true').textContent, 'Morgenmad')
})

test('bred visning viser alle fire kolonner uden faner', async t => {
  const raekker = bygUge(uge)
  const wide = await mount(t, h(UgeOverblikView, { raekker, today: '2026-11-05', bred: true, hour: 9 }))
  assert.equal(tabsOf(wide.host).length, 0)
  assert.deepEqual(all(wide.host, 'thead th').filter(n => n.getAttribute('data-mikro-del') === null).map(n => n.textContent), ['Dag', 'Morgenmad', 'Frokost', 'Aftensmad', 'Mellemmåltid'])
})

test('uden plan vises intet nyt', async t => {
  const f = fixture()
  const ui = await mount(t, h(UgeOverblik, { athleteId, date, client: f.client }))
  await act(async () => { await tick(); await tick() })
  assert.equal(all(ui.host, 'section').length, 0)
  assert.equal(ui.host.textContent, '')
})

test('med plan læser komponenten ugen og viser den', async t => {
  const f = fixture(); f.approve()
  const ui = await mount(t, h(UgeOverblik, { athleteId, date, client: f.client }))
  await act(async () => { for (let i = 0; i < 20; i++) await tick() })
  assert.equal(all(ui.host, 'section').length, 1)
  assert.equal(ugeRaekker(ui.host).length, 7)
})
