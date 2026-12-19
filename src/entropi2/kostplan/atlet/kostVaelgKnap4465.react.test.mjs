// Ordre 4465 (4461s blindtest, Marc 18. dec. kl. 20:41: kosten forvirrer en atlet). Knappen til de andre dage starter med et verbum og er kort,
// hjælpeteksten peger på måltidslinjen, og overskriften er kort nok til to linjer ved 390 px. Syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { FOODS } from '../foedevarer/index.mjs'
import { supportedFoodSnapshot } from '../sqlSnapshot.mjs'
import { all, tick, propsOf, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'
import VaelgRetter4424 from './VaelgRetter4424.mjs'
import { startTrin, vaelgSkridt } from './vaelgModel4424.mjs'

const athleteId = '44610000-0000-4000-8000-0000000000a1'
const snap = name => supportedFoodSnapshot(FOODS.find(f => f.name === name))
const meal = (name, varer) => ({ name, portions: varer.map(([n, g]) => ({ grams: g, food: snap(n) })) })
const retter = [
  [meal('Morgenmad', [['Skyr naturel', 250], ['Havregryn', 60]]), meal('Morgenmad', [['Æg helt', 150], ['Rugbrød', 80]])],
  [meal('Frokost', [['Kyllingebryst', 150], ['Rugbrød', 100]]), meal('Frokost', [['Æg helt', 120], ['Ris kogt', 200]])],
  [meal('Aftensmad', [['Laks fersk', 180], ['Ris kogt', 250]]), meal('Aftensmad', [['Kyllingebryst', 180], ['Pasta kogt', 250]])],
]
const dato = i => `2026-12-${String(21 + i).padStart(2, '0')}`
// Mandag 21. til søndag 27.; dagtype 0 er man, ons, fre, søn og dagtype 1 tir, tor, lør. valgt: [dagtype, maaltid_nr].
function uge(valgt = []) {
  const plans = [], versions = [], alternativer = [], valg = []
  for (let i = 0; i < 7; i++) {
    const dagtype = i % 2
    plans.push({ id: `p${i}`, athlete_id: athleteId, valid_from: dato(i), status: 'godkendt' })
    versions.push({ id: `v${i}`, plan_id: `p${i}`, version_no: 1, meals: retter.map(r => r[0]) })
    retter.forEach((r, j) => r.forEach((m, k) => alternativer.push({ version_id: `v${i}`, dagtype, maaltid_nr: j, alternativ_nr: k, meal: m, created_at: '2026-12-18T20:00:00Z' })))
    for (const [t, j] of valgt) if (t === dagtype) valg.push({ version_id: `v${i}`, maaltid_nr: j, alternativ_nr: 0 })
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
async function aabn(t, today, valgt) {
  const dom = hostFixture(), root = createRoot(dom.host)
  t.after(async () => { await act(async () => { root.unmount(); await tick() }); dom.restore() })
  await act(async () => { root.render(h(VaelgRetter4424, { client: klient(uge(valgt)), athleteId, today })); await tick(); await tick() })
  const linje = dom.host.querySelector('[data-kost-vaelg-linje]')
  assert.ok(linje, 'linjen står i Kost')
  await act(async () => { propsOf(linje).onClick(); for (let i = 0; i < 6; i++) await tick() })
  return dom.host
}
const overskrift = host => host.querySelector('[data-kost-vaelg-overskrift]')?.textContent

test('kostVaelgKnap4465: knappen starter med verbum og er kort', async t => {
  const host = await aabn(t, '2026-12-20')
  const knap = host.querySelector('[data-kost-andre-dage]')
  assert.equal(knap.textContent, 'Skift til tir, tor, lør (0 af 3 måltider valgt)')
  assert.ok(knap.textContent.length <= 50)
  assert.doesNotMatch(knap.textContent, /vælg|morgenmad|frokost|aftensmad/i)
})

test('kostVaelgKnap4465: hjælpeteksten siger, at måltidslinjen trykkes, ikke retterne', async t => {
  const host = await aabn(t, '2026-12-20')
  const tekst = all(host, 'p').map(p => p.textContent).find(x => x.startsWith('Tryk på'))
  assert.equal(tekst, 'Tryk på et måltid i linjen ovenfor for at skifte til det. Retterne vælger du nedenfor.')
  assert.ok(host.querySelector('[data-kost-trin]'), 'linjen findes')
})

test('kostVaelgKnap4465: overskriften er kort (højst ca. to linjer ved 390 px)', async t => {
  const host = await aabn(t, '2026-12-20')
  assert.ok(overskrift(host).length <= 50, overskrift(host))
  assert.match(overskrift(host), /^Vælg morgenmad: /)
})
