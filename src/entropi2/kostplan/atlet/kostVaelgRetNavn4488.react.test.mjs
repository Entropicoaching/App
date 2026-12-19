// Ordre 4488 (4482 og 4483 blindtest: efter valget kan den valgte ret ikke ses, og "i morgen" står sammen med fire dage).
// Gemt-linjen siger rettens navn, og i morgen står for sig før de øvrige dage. Fast dato, syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { FOODS } from '../foedevarer/index.mjs'
import { supportedFoodSnapshot } from '../sqlSnapshot.mjs'
import { all, tick, propsOf, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'
import VaelgRetter4424 from './VaelgRetter4424.mjs'
import { gemtDage } from './vaelgModel4424.mjs'

const athleteId = '44880000-0000-4000-8000-0000000000a1'
const snap = name => supportedFoodSnapshot(FOODS.find(f => f.name === name))
const meal = (name, varer) => ({ name, portions: varer.map(([n, g]) => ({ grams: g, food: snap(n) })) })
const retter = [
  [meal('Morgenmad', [['Skyr naturel', 250], ['Havregryn', 60]]), meal('Morgenmad', [['Æg helt', 150], ['Rugbrød', 80]])],
  [meal('Aftensmad', [['Laks fersk', 180], ['Ris kogt', 250]]), meal('Aftensmad', [['Kyllingebryst', 180], ['Pasta kogt', 250]])],
]
const LOERDAG = '2026-12-19', ONSDAG = '2026-12-16'
const dato = i => `2026-12-${String(14 + i).padStart(2, '0')}`
// Dag 0 er mandag 14., dag 7 mandag 21., dag 13 søndag 27. dagtype som afsendelsen (ugedagen, mandag 0) eller som
// 4461's prøve (to dagtyper skiftevis). fra: første dag med retter (0: også den igangværende uge, 7: kun næste uge).
function uger({ fra = 0, dagtype = i => i % 7 } = {}) {
  const plans = [], versions = [], alternativer = []
  for (let i = fra; i < 14; i++) {
    plans.push({ id: `p${i}`, athlete_id: athleteId, valid_from: dato(i), status: 'godkendt' })
    versions.push({ id: `v${i}`, plan_id: `p${i}`, version_no: 1, meals: retter.map(r => r[0]) })
    retter.forEach((r, j) => r.forEach((m, k) => alternativer.push({ version_id: `v${i}`, dagtype: dagtype(i), maaltid_nr: j, alternativ_nr: k, meal: m, created_at: '2026-12-12T20:00:00Z' })))
  }
  return { kostplan_v1_plans: plans, kostplan_v1_versions: versions, kost_valg_v1_alternativer: alternativer, kost_valg_v1_valg: [], kost_oensker_v1: [] }
}
function klient(tables, skrevet = []) {
  const from = table => {
    const filtre = []
    const q = {
      select: () => q, limit: () => q, order: () => q,
      eq: (k, v) => (filtre.push(r => r[k] === v), q), in: (k, vs) => (filtre.push(r => vs.includes(r[k])), q),
      gt: (k, v) => (filtre.push(r => r[k] > v), q), gte: (k, v) => (filtre.push(r => r[k] >= v), q), lte: (k, v) => (filtre.push(r => r[k] <= v), q),
      upsert: r => (skrevet.push(r), Promise.resolve({ data: null, error: null })),
      then: (ok, fejl) => Promise.resolve({ data: (tables[table] ?? []).filter(r => filtre.every(f => f(r))), error: null }).then(ok, fejl),
    }
    return q
  }
  return { from }
}
async function aabn(t, today, tables) {
  const skrevet = []
  const dom = hostFixture(), root = createRoot(dom.host)
  t.after(async () => { await act(async () => { root.unmount(); await tick() }); dom.restore() })
  await act(async () => { root.render(h(VaelgRetter4424, { client: klient(tables, skrevet), athleteId, today })); await tick(); await tick() })
  const linje = dom.host.querySelector('[data-kost-vaelg-linje]')
  assert.ok(linje, 'linjen står i Kost')
  await act(async () => { propsOf(linje).onClick(); for (let i = 0; i < 6; i++) await tick() })
  return { host: dom.host, skrevet, tryk: async node => { await act(async () => { propsOf(node).onClick(); for (let i = 0; i < 6; i++) await tick() }) } }
}
const besked = host => host.querySelector('[data-kost-valgt-besked]')?.textContent

test('kostVaelgRetNavn4488: hverdag (onsdag) siger rettens navn, i morgen (tor) for sig og de øvrige dage efter "alle dage:"', async t => {
  const { host, tryk, skrevet } = await aabn(t, ONSDAG, uger({ dagtype: i => i % 2 }))
  await tryk(host.querySelector('[data-kost-ret="1"]'))
  assert.equal(skrevet.length, 1)
  assert.match(besked(host), /^Æg helt med rugbrød valgt og gemt til i morgen \(tor\), alle dage: .+\. Næste: aftensmad$/)
  assert.ok(!/i morgen [a-zæøå]{3}/.test(besked(host)), besked(host))
})

test('kostVaelgRetNavn4488: lørdag siger "i morgen (søn)" alene, uden "alle dage"', async t => {
  const { host, tryk } = await aabn(t, LOERDAG, uger())
  await tryk(host.querySelector('[data-kost-ret="0"]'))
  assert.equal(besked(host), 'Skyr naturel med havregryn valgt og gemt til i morgen (søn). Næste: aftensmad')
})

test('kostVaelgRetNavn4488: gemtDage skiller i morgen fra de øvrige dage og giver dato til gentagne ugedage', () => {
  assert.equal(gemtDage(['2026-12-21', '2026-12-23', '2026-12-25'], '2026-12-20'), 'i morgen (man), alle dage: ons, fre')
  assert.equal(gemtDage(['2026-12-20'], '2026-12-19'), 'i morgen (søn)')
  assert.equal(gemtDage(['2026-12-22', '2026-12-24'], '2026-12-20'), 'tir, tor')
  assert.equal(gemtDage(['2026-12-20', '2026-12-27'], '2026-12-19'), 'i morgen (søn), alle dage: søn 27.')
})
