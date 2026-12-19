// Ordre 4475 (Marc 18. dec. kl. 21:24: variation på dagen for atleten; 4469 fund 1). Har den igangværende uge retter at
// vælge imellem i morgen, kan i morgen vælges uanset ugedag, også lørdag til søndag, og næste uges dage står bagefter som
// en hel uge (hverken afkortet eller blandet med den igangværende uges dagtyper). Fast dato, syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { FOODS } from '../foedevarer/index.mjs'
import { supportedFoodSnapshot } from '../sqlSnapshot.mjs'
import { all, tick, propsOf, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'
import VaelgRetter4424 from './VaelgRetter4424.mjs'
import { kommendeDage, vaelgSkridt, startTrin } from './vaelgModel4424.mjs'

const athleteId = '44750000-0000-4000-8000-0000000000a1'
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
const dageAf = t => t.kostplan_v1_plans.map((p, i) => ({ date: p.valid_from, versionId: t.kostplan_v1_versions[i].id, meals: t.kostplan_v1_versions[i].meals }))
function klient(tables) {
  const from = table => {
    const filtre = []
    const q = {
      select: () => q, limit: () => q, order: () => q,
      eq: (k, v) => (filtre.push(r => r[k] === v), q), in: (k, vs) => (filtre.push(r => vs.includes(r[k])), q),
      gt: (k, v) => (filtre.push(r => r[k] > v), q), gte: (k, v) => (filtre.push(r => r[k] >= v), q), lte: (k, v) => (filtre.push(r => r[k] <= v), q),
      upsert: () => Promise.resolve({ data: null, error: null }),
      then: (ok, fejl) => Promise.resolve({ data: (tables[table] ?? []).filter(r => filtre.every(f => f(r))), error: null }).then(ok, fejl),
    }
    return q
  }
  return { from }
}
async function aabn(t, today, tables) {
  const dom = hostFixture(), root = createRoot(dom.host)
  t.after(async () => { await act(async () => { root.unmount(); await tick() }); dom.restore() })
  await act(async () => { root.render(h(VaelgRetter4424, { client: klient(tables), athleteId, today })); await tick(); await tick() })
  const linje = dom.host.querySelector('[data-kost-vaelg-linje]')
  assert.ok(linje, 'linjen står i Kost')
  await act(async () => { propsOf(linje).onClick(); for (let i = 0; i < 6; i++) await tick() })
  return dom.host
}
const overskrift = host => host.querySelector('[data-kost-vaelg-overskrift]')?.textContent
const chips = host => all(host, '[data-kost-dagchip]').map(c => c.textContent)
const andre = host => all(host, '[data-kost-andre-dage]').map(b => b.textContent)

test('4475: lørdag kan i morgen (søndag) vælges, og næste uge står bagefter som en hel uge', async t => {
  const host = await aabn(t, LOERDAG, uger())
  assert.equal(overskrift(host), 'Vælg morgenmad i morgen (søn)')
  assert.deepEqual(chips(host), ['i morgen søn'])
  // Næste uges 7 dage (mandag til søndag 27.) står som de andre dage, hver for sig.
  assert.deepEqual(andre(host).map(x => x.replace(/ \(.*$/, '')),
    ['Skift til man', 'Skift til tir', 'Skift til ons', 'Skift til tor', 'Skift til fre', 'Skift til lør', 'Skift til søn'])
  assert.deepEqual(kommendeDage(dageAf(uger()), uger().kost_valg_v1_alternativer, LOERDAG).map(d => d.date),
    ['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27'])
})

test('4475: lørdag med 4461-dagtyper blandes søndag ikke med næste uges mandagsgruppe', async t => {
  const tables = uger({ dagtype: i => i % 2 })
  const host = await aabn(t, LOERDAG, tables)
  assert.equal(overskrift(host), 'Vælg morgenmad i morgen (søn)')
  assert.deepEqual(chips(host), ['i morgen søn'])
  // Næste uge som i dag: to dagtyper, mandagsgruppen med søndag 27.
  assert.deepEqual(andre(host).map(x => x.replace(/ \(.*$/, '')), ['Skift til man, ons, fre, søn', 'Skift til tir, tor, lør'])
})

test('4475: lørdag uden retter i morgen er vælgeren som før (næste uge fra mandag)', async t => {
  const host = await aabn(t, LOERDAG, uger({ fra: 7 }))
  assert.equal(overskrift(host), 'Vælg morgenmad: man')
  assert.deepEqual(kommendeDage(dageAf(uger({ fra: 7 })), uger({ fra: 7 }).kost_valg_v1_alternativer, LOERDAG).map(d => d.date),
    ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27'])
})

test('4475: onsdag virker stadig: i morgen torsdag vælges for sig, ikke sammen med torsdag 24.', async t => {
  const tables = uger()
  const host = await aabn(t, ONSDAG, tables)
  assert.equal(overskrift(host), 'Vælg morgenmad i morgen (tor)')
  assert.deepEqual(chips(host), ['i morgen tor'])
  const dage = kommendeDage(dageAf(tables), tables.kost_valg_v1_alternativer, ONSDAG)
  assert.equal(dage[0].date, '2026-12-17')
  assert.equal(dage.at(-1).date, '2026-12-27')
  const skridt = vaelgSkridt(dage, tables.kost_valg_v1_alternativer, [])
  assert.ok(skridt.every(s => s.dage.length === 1), 'hver dag for sig, uger blandes ikke')
  assert.deepEqual(skridt[startTrin(skridt, ONSDAG)].dage, ['2026-12-17'])
})

test('4475: onsdag med kun næste uge er uændret', async t => {
  const host = await aabn(t, ONSDAG, uger({ fra: 7 }))
  assert.equal(overskrift(host), 'Vælg morgenmad: man')
})
