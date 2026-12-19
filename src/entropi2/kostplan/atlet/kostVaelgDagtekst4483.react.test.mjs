// Ordre 4483 (Marc 18. dec. kl. 20:41: kosten forvirrer; 4469 fund 2, 4474, 4475): vælgerens overskrift skiller i morgen fra de
// øvrige dage, og Kost-linjen og Færdig siger samme antal dage og samme startdag. Fast dato, syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { FOODS } from '../foedevarer/index.mjs'
import { supportedFoodSnapshot } from '../sqlSnapshot.mjs'
import { all, tick, propsOf, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'
import VaelgRetter4424 from './VaelgRetter4424.mjs'
import { kommendeDage, vaelgLinje, faerdigTekst } from './vaelgModel4424.mjs'

const athleteId = '44830000-0000-4000-8000-0000000000a1'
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
const ogsaa = host => host.querySelector('[data-kost-vaelg-ogsaa]')?.textContent
const dageAfDato = (t, today) => kommendeDage(dageAf(t), t.kost_valg_v1_alternativer, today)

test('4483: lørdag siger "i morgen (søn)"; næste uges dage er egen gruppe, så ingen "også"-linje', async t => {
  const host = await aabn(t, LOERDAG, uger())
  assert.equal(overskrift(host), 'Vælg morgenmad i morgen (søn)')
  assert.equal(ogsaa(host), undefined)
})

test('4483: onsdag siger "i morgen (tor)" og derunder de andre dage af dagtypen', async t => {
  const host = await aabn(t, ONSDAG, uger({ dagtype: i => i % 2 }))
  assert.equal(overskrift(host), 'Vælg morgenmad i morgen (tor)')
  assert.match(ogsaa(host), /^også /)
  assert.ok(!/i morgen/.test(ogsaa(host)))
})

test('4483: er i morgen ikke med, er der ingen "også"-linje og overskriften er som før', async t => {
  const host = await aabn(t, LOERDAG, uger({ fra: 9 }))
  assert.equal(ogsaa(host), undefined)
  assert.ok(!/i morgen/.test(overskrift(host)), overskrift(host))
})

test('4483: Kost-linjen og Færdig siger samme antal dage og samme startdag (lørdag og onsdag)', () => {
  for (const [today, n, start, forste] of [[LOERDAG, 8, 'søn 20.12.', 'søn'], [ONSDAG, 11, 'tor 17.12.', 'tor']]) {
    const dage = dageAfDato(uger(), today)
    assert.equal(dage.length, n)
    assert.equal(vaelgLinje(dage), `Vælg dine retter fra ${start} i ${n} dage`)
    const f = faerdigTekst(dage, 13)
    assert.ok(f.includes(`${n} dage`), f)
    assert.ok(f.endsWith(`Valget gælder fra ${start}`), f)
    assert.ok(f.includes(`${forste}, `), f)
  }
})
