// Ordre 4437 (Marc 18. dec.: kosten skal "gøre det nemt at organisere og planlægge sine måltider"). 4434s blinde test sagde "delvist" om
// "Valg 1 af 6 · Gælder man, ons, fre, søn": "af 6" og de andre dage var uklare. Syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { FOODS } from '../foedevarer/index.mjs'
import { supportedFoodSnapshot } from '../sqlSnapshot.mjs'
import { all, tick, propsOf, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'
import VaelgRetter4424 from './VaelgRetter4424.mjs'
import { vaelgSkridt } from './vaelgModel4424.mjs'

const athleteId = '44240000-0000-4000-8000-0000000000a1', today = '2026-12-19'
const snap = name => supportedFoodSnapshot(FOODS.find(f => f.name === name))
const meal = (name, varer) => ({ name, portions: varer.map(([n, g]) => ({ grams: g, food: snap(n) })) })
const morgen = [meal('Morgenmad', [['Skyr naturel', 250], ['Havregryn', 60]]), meal('Morgenmad', [['Æg helt', 150], ['Rugbrød', 80]])]
const aften = [meal('Aftensmad', [['Laks fersk', 180], ['Ris kogt', 250]]), meal('Aftensmad', [['Kyllingebryst', 180], ['Pasta kogt', 250]])]
const dato = i => `2026-12-${String(21 + i).padStart(2, '0')}`
function uge() {
  const plans = [], versions = [], alternativer = []
  for (let i = 0; i < 7; i++) {
    const dagtype = i % 2
    plans.push({ id: `p${i}`, athlete_id: athleteId, valid_from: dato(i), status: 'godkendt' })
    versions.push({ id: `v${i}`, plan_id: `p${i}`, version_no: 1, meals: [morgen[0], aften[0]] })
    morgen.forEach((m, k) => alternativer.push({ version_id: `v${i}`, dagtype, maaltid_nr: 0, alternativ_nr: k, meal: m, created_at: '2026-12-18T20:00:00Z' }))
    aften.forEach((m, k) => alternativer.push({ version_id: `v${i}`, dagtype, maaltid_nr: 1, alternativ_nr: k, meal: m, created_at: '2026-12-18T20:00:00Z' }))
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
  await act(async () => { await propsOf(dom.host.querySelector('[data-kost-vaelg-linje]')).onClick(); for (let i = 0; i < 6; i++) await tick() })
  return dom.host
}

test('4437: linjen siger hvilke dage valget gælder, og at de andre dage har deres eget', async t => {
  const tekst = (await aabn(t)).querySelector('[data-kost-vaelg]').textContent
  assert.match(tekst, /Valget gælder\s+man\s+ons\s+fre\s+søn\s+· måltid 1 af 2 til disse dage/)
  // Ordre 4441: "på et andet trin" er afløst af et tryk til de andre dage.
  assert.match(tekst, /Til tir, tor, lør: vælg morgenmad og aftensmad \(0 af 2 valgt\)/)
  assert.doesNotMatch(tekst, /af 4|af 6/)
})

test('4437: antallet er valg pr. dagtype, og dagene står som chips', async t => {
  const host = await aabn(t)
  assert.deepEqual(all(host, '[data-kost-dagchip]').map(c => c.textContent), ['man', 'ons', 'fre', 'søn'])
  assert.match(host.querySelector('[data-kost-vaelg]').textContent, /måltid 1 af 2 til disse dage/)
})

test('4437: modellen giver nr og antal i dagtypen samt de andre dage', () => {
  const t = uge()
  const dage = t.kostplan_v1_versions.map((v, i) => ({ athleteId, date: dato(i), versionId: v.id, meals: v.meals }))
  const s = vaelgSkridt(dage, t.kost_valg_v1_alternativer, [])
  assert.equal(s.length, 4)
  assert.deepEqual(s.map(x => [x.nrITypen, x.antalITypen]), [[1, 2], [2, 2], [1, 2], [2, 2]])
  assert.equal(s[0].andreDageTekst, 'tir, tor, lør')
  assert.equal(s[2].andreDageTekst, 'man, ons, fre, søn')
})
