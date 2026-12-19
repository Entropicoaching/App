// Ordre 4490 (Marc 18. dec. kl. 20:41: kost-interfacet forvirrer, det skal være nemt; 4484s blindtest fund 3: I dag viser dagens
// ret, mens valget gælder i morgen, og I dag viser 2 måltider mod vælgerens 4). Årsagen er data: dagens plan har færre måltider end
// morgendagens. Under knappen står i morgen-valget ("I morgen: ret, ret"), og I dag siger kort, hvor mange måltider der er i dag og
// i morgen. Vælgeren blander ikke dage med samme dagtype, men andre måltider. Fast dato (hverdag og lørdag), syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { FOODS } from '../foedevarer/index.mjs'
import { supportedFoodSnapshot } from '../sqlSnapshot.mjs'
import { tick, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'
import VaelgRetter4424 from './VaelgRetter4424.mjs'
import { retNavn, kommendeDage, vaelgSkridt } from './vaelgModel4424.mjs'

const athleteId = '44900000-0000-4000-8000-0000000000a1'
const snap = name => supportedFoodSnapshot(FOODS.find(f => f.name === name))
const meal = (name, varer) => ({ name, portions: varer.map(([n, g]) => ({ grams: g, food: snap(n) })) })
const retter = [
  [meal('Frokost', [['Kyllingebryst', 150], ['Rugbrød', 100]]), meal('Frokost', [['Æg helt', 120], ['Ris kogt', 200]])],
  [meal('Aftensmad', [['Laks fersk', 180], ['Ris kogt', 250]]), meal('Aftensmad', [['Kyllingebryst', 180], ['Pasta kogt', 250]]),
    meal('Aftensmad', [['Æg helt', 150], ['Rugbrød', 80]])],
]
const mellem = [meal('Mellemmåltid', [['Æg helt', 60], ['Rugbrød', 40]]), meal('Mellemmåltid', [['Kyllingebryst', 80], ['Rugbrød', 50]])]
const ONSDAG = '2026-12-16', LOERDAG = '2026-12-19', SOENDAG = '2026-12-20'
// Dag 0 er mandag 14., dag 5 lørdag 19., dag 6 søndag 20., dag 7 mandag 21., dag 13 søndag 27.
const dato = i => `2026-12-${String(14 + i).padStart(2, '0')}`
// valgt(i): maaltid_nr med valg (alternativ 1) på dag i. ekstra(i): dagen har også et mellemmåltid (maaltid_nr 2).
function uger({ fra = 0, dagtype = i => i % 7, valgt = () => [], ekstra = () => false } = {}) {
  const plans = [], versions = [], alternativer = [], valg = []
  for (let i = fra; i < 14; i++) {
    const dagens = ekstra(i) ? [...retter, mellem] : retter
    plans.push({ id: `p${i}`, athlete_id: athleteId, valid_from: dato(i), status: 'godkendt' })
    versions.push({ id: `v${i}`, plan_id: `p${i}`, version_no: 1, meals: dagens.map(r => r[0]) })
    dagens.forEach((r, j) => r.forEach((m, k) => alternativer.push({ version_id: `v${i}`, dagtype: dagtype(i), maaltid_nr: j, alternativ_nr: k, meal: m, created_at: '2026-12-12T20:00:00Z' })))
    for (const j of valgt(i)) valg.push({ version_id: `v${i}`, maaltid_nr: j, alternativ_nr: 1 })
  }
  return { kostplan_v1_plans: plans, kostplan_v1_versions: versions, kost_valg_v1_alternativer: alternativer, kost_valg_v1_valg: valg, kost_oensker_v1: [] }
}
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
async function monter(t, tables, today, iDagAntal) {
  const dom = hostFixture(), root = createRoot(dom.host)
  t.after(async () => { await act(async () => { root.unmount(); await tick() }); dom.restore() })
  await act(async () => { root.render(h(VaelgRetter4424, { client: klient(tables), athleteId, today, iDagAntal })); await tick(); await tick() })
  return dom.host
}
const forventet = `I morgen: ${retNavn(retter[0][1])}, ${retNavn(retter[1][1])}`

test('kostIDagVaelger4490: hverdag, valgt til i morgen står under knappen, og I dag siger antallet af måltider', async t => {
  const host = await monter(t, uger({ valgt: i => (i === 3 ? [0, 1] : []) }), ONSDAG, 1)
  const indgang = host.querySelector('[data-kost-vaelg-indgang="vaelg"]')
  assert.ok(indgang, 'knappen står, resten af ugen er ikke valgt')
  assert.match(indgang.querySelector('[data-kost-vaelg-linje]').textContent, /^Vælg dine retter/)
  const linje = indgang.querySelector('[data-kost-i-morgen-valg]')
  assert.equal(linje?.textContent, forventet)
  assert.ok(indgang.textContent.indexOf('Vælg dine retter') < indgang.textContent.indexOf('I morgen:'), 'linjen står under knappen')
  assert.equal(indgang.querySelector('[data-kost-i-dag-antal]')?.textContent, '1 måltid planlagt i dag, 2 i morgen.')
})

test('kostIDagVaelger4490: lørdag, søndagens valg står som i morgen', async t => {
  const host = await monter(t, uger({ valgt: i => (i === 6 ? [0, 1] : []) }), LOERDAG, 2)
  assert.equal(host.querySelector('[data-kost-i-morgen-valg]')?.textContent, forventet)
  assert.equal(host.querySelector('[data-kost-i-dag-antal]'), null, 'samme antal i dag og i morgen giver ingen linje')
})

test('kostIDagVaelger4490: intet valgt til i morgen giver ingen i morgen-linje', async t => {
  const host = await monter(t, uger({ valgt: i => (i === 4 ? [0, 1] : []) }), ONSDAG, 2)
  assert.ok(host.querySelector('[data-kost-vaelg-linje]'))
  assert.equal(host.querySelector('[data-kost-i-morgen-valg]'), null)
})

test('kostIDagVaelger4490: vælgeren viser kun måltider, der findes på dagen (samme dagtype, andre måltider)', () => {
  const t = uger({ fra: 7, dagtype: () => 0, ekstra: i => i === 9 })
  const dage = t.kostplan_v1_plans.map((p, k) => ({ date: p.valid_from, versionId: t.kostplan_v1_versions[k].id, meals: t.kostplan_v1_versions[k].meals }))
  const skridt = vaelgSkridt(kommendeDage(dage, t.kost_valg_v1_alternativer, SOENDAG), t.kost_valg_v1_alternativer, [])
  const iMorgen = skridt.filter(s => s.dage.includes('2026-12-21'))
  assert.deepEqual(iMorgen.map(s => s.navn), ['Frokost', 'Aftensmad'])
  const mellemTrin = skridt.find(s => s.navn === 'Mellemmåltid')
  assert.ok(mellemTrin, 'onsdagens mellemmåltid kan vælges')
  assert.deepEqual(mellemTrin.dage, ['2026-12-23'])
  assert.ok(iMorgen.every(s => !s.dage.includes('2026-12-23')), 'onsdag vælges for sig')
})

test('kostIDagVaelger4490: KostIDag giver vælgeren antallet af dagens måltider', () => {
  const kilde = readFileSync(new URL('./KostIDag.mjs', import.meta.url), 'utf8')
  assert.match(kilde, /iDagAntal: planMeals\.length/)
})
