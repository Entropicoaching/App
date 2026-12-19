// Ordre 4453 (Marc 18. dec. kl. 21:24: variation på dagen for atleten). 4446's brugertest fund 1 og 3: linjen kræver ikke
// længere en hel uge, og Færdig viser de valgte retter pr. dag og fra hvilken dato valget gælder. Syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { FOODS } from '../foedevarer/index.mjs'
import { supportedFoodSnapshot } from '../sqlSnapshot.mjs'
import { all, propsOf, tick, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'
import VaelgRetter4424 from './VaelgRetter4424.mjs'
import * as model from './vaelgModel4424.mjs'

const athleteId = '44530000-0000-4000-8000-0000000000a1', today = '2026-12-19'
const snap = name => supportedFoodSnapshot(FOODS.find(f => f.name === name))
const meal = (name, varer) => ({ name, portions: varer.map(([n, g]) => ({ grams: g, food: snap(n) })) })
const morgen = [meal('Morgenmad', [['Skyr naturel', 250], ['Havregryn', 60]]), meal('Morgenmad', [['Æg helt', 150], ['Rugbrød', 80]])]
const aften = [meal('Aftensmad', [['Laks fersk', 180], ['Ris kogt', 250], ['Broccoli', 150]]),
  meal('Aftensmad', [['Kyllingebryst', 180], ['Pasta kogt', 250], ['Gulerod', 100]])]
// Dage som coachens dags-editor sender dem: dagtype er ugedagen (planAdapter), én dag ad gangen.
function dage(datoer) {
  const plans = [], versions = [], alternativer = []
  datoer.forEach((date, i) => {
    const p = `p${i}`, v = `v${i}`, dagtype = (new Date(date + 'T12:00:00Z').getUTCDay() + 6) % 7
    plans.push({ id: p, athlete_id: athleteId, valid_from: date, status: 'godkendt' })
    versions.push({ id: v, plan_id: p, version_no: 1, meals: [morgen[0], aften[0]] })
    morgen.forEach((m, k) => alternativer.push({ version_id: v, dagtype, maaltid_nr: 0, alternativ_nr: k, meal: m, created_at: '2026-12-18T20:00:00Z' }))
    aften.forEach((m, k) => alternativer.push({ version_id: v, dagtype, maaltid_nr: 1, alternativ_nr: k, meal: m, created_at: '2026-12-18T20:00:00Z' }))
  })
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
      insert(row) { tables[table].push(row); return Promise.resolve({ data: null, error: null }) },
      then: (ok, fejl) => Promise.resolve({ data: (tables[table] ?? []).filter(r => filtre.every(f => f(r))), error: null }).then(ok, fejl),
    }
    return q
  }
  return { from }
}
async function monter(t, tabeller) {
  const dom = hostFixture(), root = createRoot(dom.host), c = klient(tabeller)
  t.after(async () => { await act(async () => { root.unmount(); await tick() }); dom.restore() })
  await act(async () => { root.render(h(VaelgRetter4424, { client: c, athleteId, today })); await tick(); await tick() })
  const tryk = async node => { assert.ok(node); await act(async () => { await propsOf(node).onClick(); for (let i = 0; i < 6; i++) await tick() }) }
  return { host: dom.host, tryk }
}
const chips = host => all(host, '[data-kost-dagchip]').map(n => n.textContent)

test('4453 fund 1: én dag fra dags-editoren (i morgen) giver linjen, og vælgeren viser kun den dag', async t => {
  const { host, tryk } = await monter(t, dage(['2026-12-20']))
  const linje = host.querySelector('[data-kost-vaelg-linje]')
  assert.ok(linje, 'linjen vises uden en hel uge')
  assert.match(linje.textContent, /^Vælg dine retter til i morgen/)
  await tryk(linje)
  assert.deepEqual(chips(host), ['i morgen søn'])
  assert.equal(host.querySelector('[data-kost-andre-dage]'), null, 'ingen andre dage uden valg')
})

test('4453: igangværende uge viser de kommende dage; i dag og dage uden valg er ikke med', async t => {
  const tab = dage(['2026-12-19', '2026-12-20', '2026-12-22'])
  tab.kostplan_v1_plans.push({ id: 'pu', athlete_id: athleteId, valid_from: '2026-12-21', status: 'godkendt' })
  tab.kostplan_v1_versions.push({ id: 'vu', plan_id: 'pu', version_no: 1, meals: [morgen[0], aften[0]] })
  const { host, tryk } = await monter(t, tab)
  const linje = host.querySelector('[data-kost-vaelg-linje]')
  assert.ok(linje, 'linjen vises i en igangværende uge')
  assert.match(linje.textContent, /^Vælg dine retter fra i morgen og frem/)
  await tryk(linje)
  const tekster = [...chips(host), ...all(host, '[data-kost-andre-dage]').map(n => n.textContent)].join(' ')
  assert.ok(chips(host).includes('i morgen søn'))
  assert.doesNotMatch(tekster, /lør|man/, 'i dag (lør) og mandag uden valg er ikke med')
  assert.match(tekster, /tir/)
})

test('4453 fund 3: Færdig viser de valgte retter pr. dag over varelisten, samme antal og fra hvilken dato', async t => {
  const tab = dage(['2026-12-20', '2026-12-22'])
  const { host, tryk } = await monter(t, tab)
  await tryk(host.querySelector('[data-kost-vaelg-linje]'))
  for (let i = 0; i < 6 && host.querySelector('[data-kost-vaelg]'); i++) await tryk(all(host, '[data-kost-ret]')[1])
  const f = host.querySelector('[data-kost-vaelg-faerdig]')
  assert.ok(f, 'Færdig vises')
  const retter = f.querySelector('[data-kost-vaelg-retter]')
  assert.ok(retter, 'de valgte retter står i Færdig')
  const tekst = retter.textContent
  assert.match(tekst, /søn 20\.12\./)
  assert.match(tekst, /tir 22\.12\./)
  assert.ok(tekst.includes(model.retNavn(aften[1])) && tekst.includes(model.retNavn(morgen[1])), tekst)
  assert.ok(!tekst.includes(model.retNavn(aften[0])), tekst)
  const kd = tab.kostplan_v1_versions.map((v, i) => ({ date: tab.kostplan_v1_plans[i].valid_from, versionId: v.id, meals: v.meals }))
  const antal = model.indkoebAfVaelg(kd, tab.kost_valg_v1_alternativer, tab.kost_valg_v1_valg).length
  const p = f.querySelector('p').textContent
  assert.ok(p.startsWith(`${antal} varer til `), p)
  assert.match(p, /Valget gælder fra søn 20\.12\.$/)
  assert.doesNotMatch(p, /\.\./, 'intet dobbelt punktum')
  // Retterne står over varelisten (første ul i Færdig er retternes, ikke varernes).
  assert.ok(all(f, 'ul')[0].closest?.('[data-kost-vaelg-retter]') ?? retter.contains(all(f, 'ul')[0]))
})

test('4453 model: kanVaelge kræver kun én kommende dag; hel uge giver stadig "næste uge"', () => {
  assert.equal(model.kanVaelge([{ date: '2026-12-20' }], today), true)
  assert.equal(model.kanVaelge([{ date: '2026-12-19' }], today), false)
  assert.equal(model.kanVaelge([], today), false)
  const uge = Array.from({ length: 7 }, (_, i) => ({ date: `2026-12-${21 + i}` }))
  assert.equal(model.vaelgLinje(uge), model.VAELG_LINJE)
  assert.match(model.faerdigTekst(uge, 13), /^13 varer til næste uge, 21\.12\. til 27\.12\./)
})
