// Ordre 4441 (Marc 18. dec.: kosten skal "gøre det nemt at organisere og planlægge sine måltider"). 4437s blinde test sagde
// "delvist": atleten forstod dagene, men ikke hvor tir, tor, lør vælges, og om de skal gøre noget. Nu står de andre dage som tryk
// under "Valget gælder", med hvor mange måltider der er valgt. Syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { FOODS } from '../foedevarer/index.mjs'
import { supportedFoodSnapshot } from '../sqlSnapshot.mjs'
import { all, tick, propsOf, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'
import VaelgRetter4424 from './VaelgRetter4424.mjs'
import { vaelgSkridt, andreDagtyper } from './vaelgModel4424.mjs'

const athleteId = '44410000-0000-4000-8000-0000000000a1', today = '2026-12-19'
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
const chips = host => all(host, '[data-kost-dagchip]').map(c => c.textContent)

test('4441: under "Valget gælder" står de andre dage som et tryk med hvor mange der er valgt', async t => {
  const { host } = await aabn(t)
  const knapper = all(host, '[data-kost-andre-dage]')
  assert.equal(knapper.length, 1)
  assert.equal(knapper[0].tagName, 'BUTTON')
  assert.match(knapper[0].textContent, /^Til tir, tor, lør: vælg morgenmad og aftensmad \(0 af 2 valgt\)/)
  assert.doesNotMatch(host.textContent, /på et andet trin/)
})

test('4441: trykket fører direkte til de andre dages valg, og de står som valgt, når de er færdige', async t => {
  const { host, tryk } = await aabn(t)
  assert.deepEqual(chips(host), ['man', 'ons', 'fre', 'søn'])
  await tryk(host.querySelector('[data-kost-andre-dage]'))
  assert.deepEqual(chips(host), ['tir', 'tor', 'lør'])
  assert.match(host.querySelector('[data-kost-andre-dage]').textContent, /^Til man, ons, fre, søn: vælg morgenmad og aftensmad \(0 af 2 valgt\)/)
  await tryk(host.querySelector('[data-kost-ret="0"]'))
  assert.deepEqual(chips(host), ['tir', 'tor', 'lør'])
  await tryk(host.querySelector('[data-kost-ret="1"]'))
  // Tir, tor, lør er færdige; næste trin er det første, der mangler: man, ons, fre, søn.
  assert.deepEqual(chips(host), ['man', 'ons', 'fre', 'søn'])
  assert.match(host.querySelector('[data-kost-andre-dage]').textContent, /^Tir, tor, lør: valgt ✓/)
  assert.equal(host.querySelector('[data-kost-vaelg-faerdig]'), null)
})

test('4441: modellen giver de andre dagtyper med valgt, antal og trin', () => {
  const tb = uge()
  const dage = tb.kostplan_v1_versions.map((v, i) => ({ athleteId, date: dato(i), versionId: v.id, meals: v.meals }))
  const s = vaelgSkridt(dage, tb.kost_valg_v1_alternativer, [{ version_id: 'v1', maaltid_nr: 0, alternativ_nr: 1 }])
  assert.deepEqual(andreDagtyper(s, s[0]).map(({ dageTekst, maaltiderTekst, valgt, antal, faerdig, trin }) => ({ dageTekst, maaltiderTekst, valgt, antal, faerdig, trin })),
    [{ dageTekst: 'tir, tor, lør', maaltiderTekst: 'morgenmad og aftensmad', valgt: 1, antal: 2, faerdig: false, trin: 3 }])
  assert.deepEqual(andreDagtyper(s, s[2]).map(x => [x.dageTekst, x.valgt, x.trin]), [['man, ons, fre, søn', 0, 0]])
  assert.deepEqual(andreDagtyper([s[0], s[1]], s[0]), [])
})
