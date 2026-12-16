// 4288 (Marc 15. dec.: "kode det gamle væk så det hele styres fra et sted"; "i sær når den samme ting opstår 2 gnge"):
// på Kost-siden findes vægt, måltidslog og vand hver præcis ét sted, og et logget måltid rettes og slettes i den nye log.
// Dagbogens Ret og Se historik bor i Kost i dag; trackerens vægt, hurtiglog og vand er væk. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import Entropi2Kost from '../../Entropi2Kost.mjs'
import { fixture, athleteId, date } from './daySession.fixture.mjs'
import { all, propsOf, tick, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'

const raekke = { id: 'syntetisk-4288-1', athlete_id: athleteId, date, meal: 'Syntetisk skyr', kcal: 200, protein: 20, carb: 10, fat: 5 }

async function mount(t) {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(date + 'T12:00:00+01:00') })
  const f = fixture(); f.approve(); f.rows.push({ ...raekke })
  const dom = hostFixture(), root = createRoot(dom.host)
  dom.globals({ localStorage: f.storage })
  t.after(async () => { await act(async () => { root.unmount(); await tick() }); dom.restore() })
  const props = { enabled: true, athlete: { id: athleteId, kcal_target: 2600, protein_target: 160 }, date, client: f.client, foods: [],
    weightLogs: [], weightStatus: { athleteId, state: 'ready' }, weightInput: '', onWeightInput() {}, async logWeight() {}, currentDay: () => date }
  await act(async () => { root.render(h(StrictMode, null, h(Entropi2Kost, props))); for (let i = 0; i < 10; i++) await tick() })
  const card = () => all(dom.host, 'section').find(n => n.getAttribute('aria-label') === 'Kost i dag')
  const klik = async node => { await act(async () => { propsOf(node).onClick(); for (let i = 0; i < 10; i++) await tick() }) }
  // Loggen i Kost i dag står bag ét tryk.
  await klik(all(card(), '[data-kost-log-knap]')[0])
  return { f, dom, card, klik }
}

const label = (n, tekst) => n.getAttribute('aria-label') === tekst || n.getAttribute('data-focus') === tekst

test('4288: vægt, måltidslog og vand findes hver præcis ét sted på Kost-siden', async t => {
  const r = await mount(t)
  const inputs = all(r.dom.host, 'input')
  const vaegt = inputs.filter(n => label(n, 'Vægt i kg') || label(n, 'field-Vægt (kg)'))
  const maaltid = inputs.filter(n => label(n, 'Nyt måltid') || label(n, 'field-Måltid') || label(n, 'food-search'))
  assert.equal(vaegt.length, 1, 'vægtfelter')
  assert.equal(maaltid.length, 1, 'felter til nyt måltid')
  assert.equal(all(r.dom.host, '[data-kost-vand-log]').length, 1, 'vandlog')
  // Det hele ligger i den nye log i Kost i dag.
  assert.ok(vaegt.every(n => r.card().contains(n)) && maaltid.every(n => r.card().contains(n)))
  assert.ok(all(r.dom.host, '[data-kost-vand-log]').every(n => r.card().contains(n)), 'vand står i Kost i dag')
  // Trackerens gamle overskrifter og knappen, der åbnede den, er væk.
  const tekster = all(r.dom.host, 'h2, h3, summary, button').map(n => n.textContent.trim())
  for (const gammel of ['Din vægt', 'Log hurtigt', 'Notér et måltid', 'Kostlog, vægt og vand', 'Log mad', 'Vand og væskemål', 'Kostlog og vejning'])
    assert.ok(!tekster.includes(gammel), gammel + ' står stadig: ' + tekster.join(' | '))
})

test('4288: et logget måltid rettes og slettes i den nye log, og historikken ses der', async t => {
  const r = await mount(t)
  const ret = all(r.card(), 'button').find(n => n.getAttribute('aria-label') === 'Ret måltid: Syntetisk skyr')
  assert.ok(ret, 'Ret måltid i Kost i dag: ' + all(r.card(), 'button').map(n => n.getAttribute('aria-label') || n.textContent).join(' | '))
  await r.klik(ret)
  const kcal = all(r.card(), 'input').find(n => n.getAttribute('aria-label') === 'Energi (kcal)')
  assert.equal(kcal.value, '200')
  await act(async () => { propsOf(kcal).onChange({ currentTarget: { value: '250' } }); await tick() })
  await r.klik(all(r.card(), 'button').find(n => n.textContent === 'Gem ændring'))
  assert.equal(r.f.rows.find(row => row.id === raekke.id)?.kcal, 250, 'rækken er rettet')
  const historik = all(r.card(), 'button').find(n => n.textContent === 'Se historik')
  assert.ok(historik, 'Se historik i Kost i dag')
  await r.klik(historik)
  assert.ok(all(r.card(), 'h3').some(n => n.textContent === 'Historik · seneste 30 dage'))
  assert.ok(all(r.card(), 'li').some(n => n.textContent.startsWith('Syntetisk skyr · 250 kcal')))
  await r.klik(all(r.card(), 'button').find(n => n.getAttribute('aria-label') === 'Fjern måltid: Syntetisk skyr'))
  assert.equal(r.f.rows.some(row => row.id === raekke.id), false, 'rækken er slettet')
})
