// 4229 (overdragelsen 14. dec.: "Kost testugen ... vejning, kcal, Ugen, indkøb skal virke hver dag"): tre fund fra en hel
// testuge i mocken. 1) Ugen talte planens kcal for et spist måltid, også når gram var rettet. 2) Ret mængde krævede
// tryk i feltet og sletning af det gamle tal, og Enter gemte ikke. 3) "Vægt gemt: 82.4 kg." stod med punktum under "82,4 kg".
// Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { readFileSync } from 'node:fs'
import Entropi2Kost from '../../Entropi2Kost.mjs'
import { UgeOverblikView } from './UgeOverblik.mjs'
import { ugeDatoer, bygUge } from './ugeOverblikModel.mjs'
import { dagSum } from './UgeDage.mjs'
import { fixture, athleteId, date } from './daySession.fixture.mjs'
import { all, propsOf, tick, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'

const food = (id, name, grams, kcal100, protein100) => ({ id, name, grams, kcal100, protein100, carb100: 10, fat100: 5 })
const today = '2026-11-05'
const uge = ugeDatoer(today).map(d => ({ date: d, targets: { kcal: 2000, protein: 160 }, meals: [
  { id: d + 'm', name: 'Morgenmad', foods: [food('a', 'Skyr', 200, 60, 11), food('b', 'Havregryn', 50, 370, 13)] },
  { id: d + 'f', name: 'Frokost', foods: [food('c', 'Rugbrød', 100, 210, 6)] }] }))

test('4229 fund 1: Ugen tæller det spiste med de rettede gram, ikke planens', async t => {
  // Morgenmad efter plan er 305 kcal; atleten har rettet til halvdelen (152,5 kcal, 14,5 g protein).
  const spist = new Map([[today + 'm', { kcal: 152.5, protein: 14.5 }]])
  const sum = dagSum(bygUge(uge).find(r => r.date === today), spist)
  assert.deepEqual(sum.spist, { kcal: 152.5, protein: 14.5 })
  assert.equal(sum.plan.kcal, 515)
  // Et sæt uden tal (ældre kaldere) tæller stadig planens tal.
  assert.equal(dagSum(bygUge(uge).find(r => r.date === today), new Set([today + 'm'])).spist.kcal, 305)
  const dom = hostFixture(), root = createRoot(dom.host)
  t.after(async () => { await act(async () => { root.unmount(); await tick() }); dom.restore() })
  await act(async () => { root.render(h(UgeOverblikView, { dage: true, raekker: bygUge(uge), today, bred: false, hour: 9, spist })); await tick() })
  const boks = all(dom.host, 'div').find(n => n.getAttribute('data-dag-sum') !== null)
  assert.equal(boks.getAttribute('data-dag-sum'), 'spist')
  assert.match(boks.textContent, /153\s*\/ 2\.000 kcal/)
  const kort = all(dom.host, 'button').filter(n => n.getAttribute('data-maaltid-kort') !== null)
  assert.ok(all(kort[0], 'span').some(n => n.getAttribute('data-spist') !== null), 'kortet står stadig som spist')
  // Kost giver Ugen de spiste tal (dagsmodellens values efter rettede gram).
  const frame = readFileSync(new URL('./KostDayFrame.mjs', import.meta.url), 'utf8')
  assert.match(frame, /new Map\([^\n]*meal\.eaten[^\n]*meal\.values/)
})

async function mount(t) {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(date + 'T12:00:00+01:00') })
  const f = fixture({}); f.approve()
  const dom = hostFixture(), root = createRoot(dom.host)
  dom.globals({ localStorage: f.storage })
  const warnings = [], original = console.error
  console.error = (...args) => warnings.push(args.map(String).join(' '))
  t.after(async () => { try { await act(async () => { root.unmount(); await tick() }); assert.deepEqual(warnings, []) } finally { console.error = original; dom.restore() } })
  const weight = { input: '', saved: [] }
  const props = () => ({ enabled: true, athlete: { id: athleteId, kcal_target: 2600, protein_target: 160 }, date, client: f.client, foods: [],
    weightLogs: [], weightInput: weight.input, onWeightInput: v => { weight.input = v }, async logWeight() { weight.saved.push(weight.input); weight.input = '' },
    currentDay: () => date })
  const render = () => act(async () => { root.render(h(StrictMode, null, h(Entropi2Kost, props()))); for (let i = 0; i < 8; i++) await tick() })
  await render()
  const card = () => all(dom.host, 'section').find(n => n.getAttribute('aria-label') === 'Kost i dag')
  const labelled = label => all(card(), 'button').find(n => n.getAttribute('aria-label') === label)
  const press = async node => { assert.ok(node); await act(async () => { await propsOf(node).onClick(); for (let i = 0; i < 12; i++) await tick() }) }
  return { ...dom, f, weight, render, card, labelled, press }
}

test('4229 fund 2: Ret mængde står klar til at skrive (fokus, tallet markeret), og Enter gemmer', async t => {
  const r = await mount(t)
  await r.press(r.labelled('Frokost <syntetisk>: spist som planlagt'))
  await r.press(r.labelled('Ret mængde: Frokost <syntetisk>'))
  const field = () => all(r.card(), 'input').find(n => n.getAttribute('aria-label') === 'Ny mængde Frokost <syntetisk>')
  assert.equal(propsOf(field()).autoFocus, true, 'feltet får fokus')
  let valgt = false
  propsOf(field()).onFocus({ currentTarget: { select: () => { valgt = true } } })
  assert.equal(valgt, true, 'det gamle tal er markeret, så nye cifre erstatter det')
  await act(async () => { propsOf(field()).onChange({ currentTarget: { value: '300' } }); await tick() })
  const form = all(r.card(), 'form').find(n => all(n, 'input').includes(field()))
  assert.ok(form, 'mængden står i en formular')
  await act(async () => { await propsOf(form).onSubmit({ preventDefault() {} }); for (let i = 0; i < 12; i++) await tick() })
  assert.deepEqual(r.f.rows.filter(row => row.date === date).map(row => [row.meal, row.kcal]), [['Frokost <syntetisk>', 300]])
  assert.match(r.card().textContent, /Spist: Frokost <syntetisk> · 300 g/)
})

test('4229 fund 3: Vægt gemt skrives med komma som resten af appen', async t => {
  const r = await mount(t)
  const felt = all(r.card(), 'input').find(n => n.getAttribute('aria-label') === 'Vægt i kg')
  await act(async () => { propsOf(felt).onChange({ currentTarget: { value: '82.4' } }); await tick() })
  await r.render()
  const form = all(r.card(), 'form').find(n => all(n, 'input').some(i => i.getAttribute('aria-label') === 'Vægt i kg'))
  await act(async () => { await propsOf(form).onSubmit({ preventDefault() {} }); for (let i = 0; i < 8; i++) await tick() })
  await r.render()
  assert.deepEqual(r.weight.saved, ['82.4'])
  assert.match(r.card().textContent, /Vægt gemt: 82,4 kg\./)
  assert.doesNotMatch(r.card().textContent, /82\.4/)
})
