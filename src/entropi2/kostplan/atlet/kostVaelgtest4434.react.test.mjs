// Ordre 4434 (Marc 18. dec.: kosten skal "gøre det nemt at organisere og planlægge sine måltider"). Fire fund fra 4424s brugertest. Syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { FOODS } from '../foedevarer/index.mjs'
import { supportedFoodSnapshot } from '../sqlSnapshot.mjs'
import { all, propsOf, tick, button, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'
import VaelgRetter4424 from './VaelgRetter4424.mjs'
import * as model from './vaelgModel4424.mjs'
import { VAELG_LINJE, RET_VALG, vaelgSkridt, alleValgt, kanVaelge, indkoebAfVaelg, medValg, retNavn } from './vaelgModel4424.mjs'

const athleteId = '44240000-0000-4000-8000-0000000000a1', today = '2026-12-19'
const snap = name => supportedFoodSnapshot(FOODS.find(f => f.name === name))
const meal = (name, varer) => ({ name, portions: varer.map(([n, g]) => ({ grams: g, food: snap(n) })) })
const morgen = [meal('Morgenmad', [['Skyr naturel', 250], ['Havregryn', 60]]), meal('Morgenmad', [['Æg helt', 150], ['Rugbrød', 80]])]
const aften = [meal('Aftensmad', [['Laks fersk', 180], ['Ris kogt', 250], ['Broccoli', 150]]),
  meal('Aftensmad', [['Kyllingebryst', 180], ['Pasta kogt', 250], ['Gulerod', 100]]),
  meal('Aftensmad', [['Hakket oksekød 8%', 160], ['Kartofler kogte', 300], ['Ærter frosne', 100]])]
const dato = i => `2026-12-${String(21 + i).padStart(2, '0')}`
// Ugen: 7 dage, to dagtyper (træning man/ons/fre/søn, hvile tir/tor/lør), morgenmad 2 retter og aftensmad 3 retter.
function uge() {
  const plans = [], versions = [], alternativer = []
  for (let i = 0; i < 7; i++) {
    const p = `p${i}`, v = `v${i}`, dagtype = i % 2
    plans.push({ id: p, athlete_id: athleteId, valid_from: dato(i), status: 'godkendt' })
    versions.push({ id: v, plan_id: p, version_no: 1, meals: [morgen[0], aften[0]] })
    morgen.forEach((m, k) => alternativer.push({ version_id: v, dagtype, maaltid_nr: 0, alternativ_nr: k, meal: m, created_at: '2026-12-18T20:00:00Z' }))
    aften.forEach((m, k) => alternativer.push({ version_id: v, dagtype, maaltid_nr: 1, alternativ_nr: k, meal: m, created_at: '2026-12-18T20:00:00Z' }))
  }
  return { kostplan_v1_plans: plans, kostplan_v1_versions: versions, kost_valg_v1_alternativer: alternativer, kost_valg_v1_valg: [], kost_oensker_v1: [] }
}
// Lille læse/skrive-klient i hukommelsen (select, eq, in, gt, lte, order, limit, upsert, insert).
function klient(tables) {
  const skrevet = []
  const from = table => {
    const filtre = []
    const q = {
      select: () => q, limit: () => q, order: () => q,
      eq: (k, v) => (filtre.push(r => r[k] === v), q), in: (k, vs) => (filtre.push(r => vs.includes(r[k])), q),
      gt: (k, v) => (filtre.push(r => r[k] > v), q), gte: (k, v) => (filtre.push(r => r[k] >= v), q), lte: (k, v) => (filtre.push(r => r[k] <= v), q),
      upsert(rows) {
        skrevet.push({ table, rows })
        for (const r of rows) {
          const i = tables[table].findIndex(x => x.version_id === r.version_id && x.maaltid_nr === r.maaltid_nr)
          if (i >= 0) tables[table][i] = r; else tables[table].push(r)
        }
        return Promise.resolve({ data: null, error: null })
      },
      insert(row) { skrevet.push({ table, rows: [row] }); tables[table].push(row); return Promise.resolve({ data: null, error: null }) },
      then: (ok, fejl) => Promise.resolve({ data: (tables[table] ?? []).filter(r => filtre.every(f => f(r))), error: null }).then(ok, fejl),
    }
    return q
  }
  return { from, skrevet }
}
const dage = t => t.kostplan_v1_versions.map((v, i) => ({ athleteId, date: dato(i), versionId: v.id, meals: v.meals }))

async function monter(t, tabeller) {
  const dom = hostFixture(), root = createRoot(dom.host), c = klient(tabeller)
  t.after(async () => { await act(async () => { root.unmount(); await tick() }); dom.restore() })
  await act(async () => { root.render(h(VaelgRetter4424, { client: c, athleteId, today })); await tick(); await tick() })
  const tryk = async node => { assert.ok(node); await act(async () => { await propsOf(node).onClick(); for (let i = 0; i < 6; i++) await tick() }) }
  return { host: dom.host, c, tryk }
}

test('4434 fund 1: dagtypen vises som ugedage, ikke som "Dagtype 1 af 2"', async t => {
  const { host, tryk } = await monter(t, uge())
  await tryk(host.querySelector('[data-kost-vaelg-linje]'))
  const tekst = host.querySelector('[data-kost-vaelg]').textContent
  assert.doesNotMatch(tekst, /Dagtype/)
  assert.match(tekst, /gælder\s+man\s+ons\s+fre\s+søn/)
})

test('4434 fund 2: indkøbslisten siger hvilken uge antallet gælder (datoer)', async t => {
  const { host, tryk } = await monter(t, uge())
  await tryk(host.querySelector('[data-kost-vaelg-linje]'))
  for (const nr of [1, 2, 0, 1]) await tryk(all(host, '[data-kost-ret]')[nr])
  assert.match(host.querySelector('[data-kost-vaelg-faerdig]').textContent, /\d+ varer til næste uge, 21\.12\. til 27\.12\./)
})

test('4434 fund 3: det valgte retkort er tydeligt markeret med flueben og aria-pressed', async t => {
  const { host, tryk } = await monter(t, uge())
  await tryk(host.querySelector('[data-kost-vaelg-linje]'))
  assert.ok(all(host, '[data-kost-ret]').every(k => propsOf(k)['aria-pressed'] === false && !k.textContent.includes('✓')))
  await tryk(all(host, '[data-kost-vaelg-aendr], [data-kost-ret]')[1])
  await tryk(button(host, 'Tilbage'))
  const kort = all(host, '[data-kost-ret]')
  assert.equal(propsOf(kort[1])['aria-pressed'], true)
  assert.match(kort[1].textContent, /✓ Valgt/)
  assert.doesNotMatch(kort[0].textContent, /✓/)
  assert.match(propsOf(kort[1]).style.border, /^3px/)
})

test('4434 fund 4 (ændret i 4453): igangværende uge uden plan i dag viser valglinjen til de kommende dage', async t => {
  // Ugen startede i går (18.), i dag (19.) mangler planen, og kun 20. til 24. kan læses. Marc 18. dec. kl. 21:24
  // (variation på dagen): de kommende dage kan vælges, så linjen står og siger fra hvilken dato.
  const igang = uge()
  igang.kostplan_v1_plans = igang.kostplan_v1_plans.slice(0, 5).map((p, i) => ({ ...p, valid_from: `2026-12-${String(20 + i).padStart(2, '0')}` }))
  igang.kostplan_v1_versions = igang.kostplan_v1_versions.slice(0, 5)
  assert.match((await monter(t, igang)).host.textContent, /^Vælg dine retter fra i morgen og frem/)
})
