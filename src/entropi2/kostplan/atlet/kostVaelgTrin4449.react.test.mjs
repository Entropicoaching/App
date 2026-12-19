// Ordre 4449 (Marc 18. dec.: kosten skal "gøre det nemt at organisere og planlægge sine måltider"). 4441s blinde test sagde
// "delvist": man kunne ikke se, at et tryk på et kort vælger og går videre, hvor frokost og aftensmad er, at skærm B ligner A,
// og knappen til de andre dage kunne ligne "tilbage". 4442 KONTROL: "Log ○" var eneste tegn på, at et tryk logger.
// Nu: trin øverst med flueben, dagen i overskriften, "Vælg denne" på hvert kort, "Valgt, næste: ..." efter valg,
// "Til man, ons, fre, søn" uden pil, og "Log som spist" som knap. Syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { FOODS } from '../foedevarer/index.mjs'
import { supportedFoodSnapshot } from '../sqlSnapshot.mjs'
import { all, tick, propsOf, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'
import VaelgRetter4424 from './VaelgRetter4424.mjs'
import Entropi2Kost from '../../Entropi2Kost.mjs'
import { fixture, athleteId as dagAtlet, date } from './daySession.fixture.mjs'

const athleteId = '44490000-0000-4000-8000-0000000000a1', today = '2026-12-19'
const snap = name => supportedFoodSnapshot(FOODS.find(f => f.name === name))
const meal = (name, varer) => ({ name, portions: varer.map(([n, g]) => ({ grams: g, food: snap(n) })) })
const retter = [
  [meal('Morgenmad', [['Skyr naturel', 250], ['Havregryn', 60]]), meal('Morgenmad', [['Æg helt', 150], ['Rugbrød', 80]])],
  [meal('Frokost', [['Kyllingebryst', 150], ['Rugbrød', 100]]), meal('Frokost', [['Æg helt', 120], ['Ris kogt', 200]])],
  [meal('Aftensmad', [['Laks fersk', 180], ['Ris kogt', 250]]), meal('Aftensmad', [['Kyllingebryst', 180], ['Pasta kogt', 250]])],
]
const dato = i => `2026-12-${String(21 + i).padStart(2, '0')}`
// Mandag til søndag; tirsdag er sin egen dagtype, resten en anden.
function uge() {
  const plans = [], versions = [], alternativer = []
  for (let i = 0; i < 7; i++) {
    const dagtype = i === 1 ? 1 : 0
    plans.push({ id: `p${i}`, athlete_id: athleteId, valid_from: dato(i), status: 'godkendt' })
    versions.push({ id: `v${i}`, plan_id: `p${i}`, version_no: 1, meals: retter.map(r => r[0]) })
    retter.forEach((r, j) => r.forEach((m, k) => alternativer.push({ version_id: `v${i}`, dagtype, maaltid_nr: j, alternativ_nr: k, meal: m, created_at: '2026-12-18T20:00:00Z' })))
  }
  return { kostplan_v1_plans: plans, kostplan_v1_versions: versions, kost_valg_v1_alternativer: alternativer, kost_valg_v1_valg: [], kost_oensker_v1: [] }
}
function klient(tables) {
  const from = table => {
    const filtre = []
    const q = {
      select: () => q, limit: () => q, order: () => q,
      eq: (k, v) => (filtre.push(r => r[k] === v), q), in: (k, vs) => (filtre.push(r => vs.includes(r[k])), q),
      gt: (k, v) => (filtre.push(r => r[k] > v), q), gte: (k, v) => (filtre.push(r => r[k] >= v), q), lte: (k, v) => (filtre.push(r => r[k] <= v), q),
      upsert(rows) {
        for (const r of rows) {
          const i = tables[table].findIndex(x => x.version_id === r.version_id && x.maaltid_nr === r.maaltid_nr)
          if (i >= 0) tables[table][i] = r; else tables[table].push(r)
        }
        return Promise.resolve({ data: null, error: null })
      },
      then: (ok, fejl) => Promise.resolve({ data: (tables[table] ?? []).filter(r => filtre.every(f => f(r))), error: null }).then(ok, fejl),
    }
    return q
  }
  return { from }
}
async function aabn(t) {
  const dom = hostFixture(), root = createRoot(dom.host)
  t.after(async () => { await act(async () => { root.unmount(); await tick() }); dom.restore() })
  await act(async () => { root.render(h(VaelgRetter4424, { client: klient(uge()), athleteId, today })); await tick(); await tick() })
  const tryk = async node => { assert.ok(node); await act(async () => { await propsOf(node).onClick(); for (let i = 0; i < 6; i++) await tick() }) }
  await tryk(dom.host.querySelector('[data-kost-vaelg-linje]'))
  return { host: dom.host, tryk }
}
const trin = host => all(host, '[data-kost-trin]').map(n => ({ tekst: n.textContent, nu: n.getAttribute('aria-current') === 'step' }))
const overskrift = host => host.querySelector('[data-kost-vaelg-overskrift]')?.textContent

test('4449: trinene står øverst med det aktuelle fremhævet, og dagen står i overskriften', async t => {
  const { host, tryk } = await aabn(t)
  assert.equal(overskrift(host), 'Vælg morgenmad: man, ons, tor, fre, lør, søn')
  assert.deepEqual(trin(host), [{ tekst: 'Morgenmad', nu: true }, { tekst: 'Frokost', nu: false }, { tekst: 'Aftensmad', nu: false }])
  await tryk(host.querySelector('[data-kost-andre-dage]'))
  assert.equal(overskrift(host), 'Vælg morgenmad: tir')
  await tryk(host.querySelector('[data-kost-ret="1"]'))
  assert.equal(overskrift(host), 'Vælg frokost: tir')
  assert.deepEqual(trin(host), [{ tekst: '✓ Morgenmad', nu: false }, { tekst: 'Frokost', nu: true }, { tekst: 'Aftensmad', nu: false }])
  // Et trin kan trykkes for at gå direkte til det måltid.
  await tryk(all(host, '[data-kost-trin]')[2])
  assert.equal(overskrift(host), 'Vælg aftensmad: tir')
})

test('4449: hvert kort har "Vælg denne", og efter valg står "Valgt og gemt til man, ons, tor, fre, lør, søn. Næste: frokost" (4470)', async t => {
  const { host, tryk } = await aabn(t)
  const kort = all(host, '[data-kost-ret]')
  assert.equal(kort.length, 2)
  for (const k of kort) assert.match(k.querySelector('[data-kost-vaelg-denne]').textContent, /^Vælg denne$/)
  assert.equal(host.querySelector('[data-kost-valgt-besked]'), null)
  await tryk(kort[0])
  assert.equal(host.querySelector('[data-kost-valgt-besked]').textContent, 'Skyr naturel med havregryn valgt og gemt til man, ons, tor, fre, lør, søn. Næste: frokost')
  await tryk(host.querySelector('[data-kost-ret="0"]'))
  assert.equal(host.querySelector('[data-kost-valgt-besked]').textContent, 'Kyllingebryst med rugbrød valgt og gemt til man, ons, tor, fre, lør, søn. Næste: aftensmad')
  await tryk(host.querySelector('[data-kost-ret="0"]'))
  // Dagtypen er færdig; næste er tirsdag.
  assert.equal(host.querySelector('[data-kost-valgt-besked]').textContent, 'Laks fersk med ris kogt valgt og gemt til man, ons, tor, fre, lør, søn. Næste: morgenmad til tir')
  assert.equal(overskrift(host), 'Vælg morgenmad: tir')
})

test('4449: knappen til de andre dage hedder "Til ..." uden tilbagepil, og 4456: har samme lyse stil som "Vælg denne"', async t => {
  const { host } = await aabn(t)
  const knap = host.querySelector('[data-kost-andre-dage]')
  assert.equal(knap.style.background, host.querySelector('[data-kost-vaelg-denne]').style.background)
  assert.equal(knap.style.color, host.querySelector('[data-kost-vaelg-denne]').style.color)
  assert.match(knap.textContent, /^Skift til tir \(0 af 3 valgt\)$/)
  assert.doesNotMatch(knap.textContent, /[›‹<←]/)
})

const skjult = n => n.hidden === true || n.getAttribute?.('hidden') != null || /display:\s*none/.test(n.getAttribute?.('style') ?? '')
const synlig = (node, host) => { for (let n = node; n && n !== host; n = n.parentElement) if (skjult(n)) return false; return true }

test('4449: spist ude viser en knap "Log som spist" i stedet for "Log ○"', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(date + 'T10:00:00+01:00') })
  const f = fixture({ lunchName: 'Kl. 20:00 · Aftensnack', tredjeMaaltid: true }); f.approve()
  const dom = hostFixture(), root = createRoot(dom.host)
  dom.globals({ localStorage: f.storage })
  t.after(async () => { await act(async () => { root.unmount(); await tick() }); dom.restore() })
  const props = { enabled: true, athlete: { id: dagAtlet, kcal_target: 2600, protein_target: 160 }, date, client: f.client, foods: [],
    weightLogs: [], weightInput: '', onWeightInput() {}, async logWeight() {}, currentDay: () => date }
  await act(async () => { root.render(h(StrictMode, null, h(Entropi2Kost, props))); for (let i = 0; i < 10; i++) await tick() })
  const synlige = sel => all(dom.host, sel).filter(n => synlig(n, dom.host))
  const tryk = async node => act(async () => { propsOf(node).onClick(); for (let i = 0; i < 12; i++) await tick() })
  await tryk(synlige('[data-tilpas-knap]')[0])
  await tryk(synlige('[data-tilpas="ude-normal"]')[0])
  const raekke = synlige('[data-i-dag-maaltid]')[0]
  const knap = raekke.querySelector('[data-log-som-spist]')
  assert.ok(knap, 'knappen findes')
  assert.equal(knap.textContent, 'Log som spist')
  assert.doesNotMatch(raekke.textContent, /Log ○/)
})

test('4456: gruppeoverskriften har hele dagnavne med dato, og linjen "måltid 1 af 3 til disse dage" er væk', async t => {
  const { host } = await aabn(t)
  assert.match(overskrift(host), /^Vælg morgenmad: man, ons, /)
  assert.doesNotMatch(host.querySelector('[data-kost-vaelg]').textContent, /måltid \d af \d|til disse dage/)
  assert.deepEqual(all(host, '[data-kost-dagchip]').map(c => c.textContent), ['man', 'ons', 'tor', 'fre', 'lør', 'søn'])
})
