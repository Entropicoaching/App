// Ordre 4474 (Marc 18. dec. kl. 21:24: "gøre det nemt at organisere og planlægge sine måltider"; 4469s blindtest fund 3: linjen
// "Vælg dine retter til næste uge" overses). Indgangen til vælgeren er en tydelig knap øverst i I dag-kortet med en linje, der siger,
// hvad den gør; efter valget står de valgte retter samme sted. Intet at vælge giver ingen indgang. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { FOODS } from '../foedevarer/index.mjs'
import { supportedFoodSnapshot } from '../sqlSnapshot.mjs'
import { tick, propsOf, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'
import VaelgRetter4424 from './VaelgRetter4424.mjs'
import { RET_VALG } from './vaelgModel4424.mjs'

const athleteId = '44740000-0000-4000-8000-0000000000a1'
const snap = name => supportedFoodSnapshot(FOODS.find(f => f.name === name))
const meal = (name, varer) => ({ name, portions: varer.map(([n, g]) => ({ grams: g, food: snap(n) })) })
const retter = [
  [meal('Frokost', [['Kyllingebryst', 150], ['Rugbrød', 100]]), meal('Frokost', [['Æg helt', 120], ['Ris kogt', 200]])],
  [meal('Aftensmad', [['Laks fersk', 180], ['Ris kogt', 250]]), meal('Aftensmad', [['Kyllingebryst', 180], ['Pasta kogt', 250]]),
    meal('Aftensmad', [['Æg helt', 150], ['Rugbrød', 80]])],
]
const dato = i => `2026-12-${String(21 + i).padStart(2, '0')}`
// Mandag 21. til søndag 27., én dagtype. valgt: maaltid_nr med valg (alternativ 1).
function uge(valgt = [], medAlternativer = true) {
  const plans = [], versions = [], alternativer = [], valg = []
  for (let i = 0; i < 7; i++) {
    plans.push({ id: `p${i}`, athlete_id: athleteId, valid_from: dato(i), status: 'godkendt' })
    versions.push({ id: `v${i}`, plan_id: `p${i}`, version_no: 1, meals: retter.map(r => r[0]) })
    if (medAlternativer) retter.forEach((r, j) => r.forEach((m, k) => alternativer.push({ version_id: `v${i}`, dagtype: 0, maaltid_nr: j, alternativ_nr: k, meal: m, created_at: '2026-12-18T20:00:00Z' })))
    for (const j of valgt) valg.push({ version_id: `v${i}`, maaltid_nr: j, alternativ_nr: 1 })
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
async function monter(t, tables) {
  const dom = hostFixture(), root = createRoot(dom.host)
  t.after(async () => { await act(async () => { root.unmount(); await tick() }); dom.restore() })
  await act(async () => { root.render(h(VaelgRetter4424, { client: klient(tables), athleteId, today: '2026-12-20' })); await tick(); await tick() })
  return dom.host
}

test('kostVaelgIndgang4474: uden valg er indgangen en tydelig knap, der siger hvad den gør, og åbner vælgeren', async t => {
  const host = await monter(t, uge())
  const indgang = host.querySelector('[data-kost-vaelg-indgang="vaelg"]')
  assert.ok(indgang, 'indgangen står')
  const knap = indgang.querySelector('[data-kost-vaelg-linje]')
  assert.equal(knap?.tagName, 'BUTTON', 'knappen står i indgangen')
  assert.match(knap.textContent, /^Vælg dine retter/)
  assert.match(knap.querySelector('[data-kost-vaelg-undertekst]').textContent, /^Vælg mellem 2 til 3 retter til hvert måltid/)
  await act(async () => { propsOf(knap).onClick(); for (let i = 0; i < 6; i++) await tick() })
  assert.ok(host.querySelector('[data-kost-vaelg]'), 'vælgeren er åben')
})

test('kostVaelgIndgang4474: delvist valgt siger, hvor mange måltider der er valgt', async t => {
  const host = await monter(t, uge([1]))
  assert.match(host.querySelector('[data-kost-vaelg-undertekst]').textContent, /^1 af 2 måltider valgt/)
})

test('kostVaelgIndgang4474: når alt er valgt, står de valgte retter samme sted med Ret valg', async t => {
  const host = await monter(t, uge([0, 1]))
  assert.equal(host.querySelector('[data-kost-vaelg-linje]'), null)
  const valgt = host.querySelector('[data-kost-vaelg-indgang="valgt"]')
  assert.ok(valgt, 'opsummeringen står')
  assert.match(valgt.textContent, /Dine retter er valgt/)
  assert.match(valgt.textContent, /man 21\.12\./)
  assert.match(valgt.textContent, /Æg/)
  assert.match(valgt.textContent, /og 5 dage mere/)
  assert.equal(valgt.querySelector('[data-kost-vaelg-ret]').textContent, RET_VALG)
})

test('kostVaelgIndgang4474: intet at vælge giver ingen indgang', async t => {
  const host = await monter(t, uge([], false))
  assert.equal(host.querySelector('[data-kost-vaelg-indgang]'), null)
  assert.equal(host.textContent, '')
})

test('kostVaelgIndgang4474: indgangen står øverst i I dag-kortet, lige under overskriften', () => {
  const kilde = readFileSync(new URL('./KostIDag.mjs', import.meta.url), 'utf8')
  assert.doesNotMatch(kilde, /quick && client && h\(VaelgRetter4424/, 'ikke længere over kortet')
  assert.match(kilde, /vaelg: quick && client \? h\(VaelgRetter4424/)
  const hoved = kilde.slice(kilde.indexOf("return h('section', { 'aria-label': 'Kost i dag', 'data-kost-i-dag': '', style: card }"))
  assert.ok(hoved.indexOf('vaelgPlads') > -1 && hoved.indexOf('vaelgPlads') < hoved.indexOf('iDagListe'), 'pladsen står før dagens måltider')
})
