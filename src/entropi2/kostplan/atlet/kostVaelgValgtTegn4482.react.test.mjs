// Ordre 4482 (4470 og 4469 fund: lys knap uden tegn, og ingen besked om at valget er gemt). Syntetiske data.
// Ordre 4470 (4459s blindtest: testeren forstår ikke, at ét valg gælder flere dage; Marc 18. dec. kl. 21:24: "gøre det nemt at
// organisere og planlægge sine måltider"). Går et måltid igen på flere dage, vælger atleten "Alle dage med denne ret (...)"
// (standard, ingen ekstra tryk) eller "Kun i morgen". Én række pr. dag; coachens uge røres ikke. Syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { FOODS } from '../foedevarer/index.mjs'
import { supportedFoodSnapshot } from '../sqlSnapshot.mjs'
import { all, tick, propsOf, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'
import VaelgRetter4424 from './VaelgRetter4424.mjs'

const athleteId = '44700000-0000-4000-8000-0000000000a1'
const snap = name => supportedFoodSnapshot(FOODS.find(f => f.name === name))
const meal = (name, varer) => ({ name, portions: varer.map(([n, g]) => ({ grams: g, food: snap(n) })) })
const retter = [
  [meal('Morgenmad', [['Skyr naturel', 250], ['Havregryn', 60]]), meal('Morgenmad', [['Æg helt', 150], ['Rugbrød', 80]])],
  [meal('Frokost', [['Kyllingebryst', 150], ['Rugbrød', 100]]), meal('Frokost', [['Æg helt', 120], ['Ris kogt', 200]])],
  [meal('Aftensmad', [['Laks fersk', 180], ['Ris kogt', 250]]), meal('Aftensmad', [['Kyllingebryst', 180], ['Pasta kogt', 250]])],
]
const dato = i => `2026-12-${String(21 + i).padStart(2, '0')}`
// Mandag 21. til søndag 27.; dagtype 0 er man, ons, fre, søn og dagtype 1 tir, tor, lør.
function uge() {
  const plans = [], versions = [], alternativer = []
  for (let i = 0; i < 7; i++) {
    plans.push({ id: `p${i}`, athlete_id: athleteId, valid_from: dato(i), status: 'godkendt' })
    versions.push({ id: `v${i}`, plan_id: `p${i}`, version_no: 1, meals: retter.map(r => r[0]) })
    retter.forEach((r, j) => r.forEach((m, k) => alternativer.push({ version_id: `v${i}`, dagtype: i % 2, maaltid_nr: j, alternativ_nr: k, meal: m, created_at: '2026-12-18T20:00:00Z' })))
  }
  return { kostplan_v1_plans: plans, kostplan_v1_versions: versions, kost_valg_v1_alternativer: alternativer, kost_valg_v1_valg: [], kost_oensker_v1: [] }
}
// Klienten husker hver skrivning (tabel, metode, rækker), så prøven kan se, at kun atletens valg skrives.
function klient(tables, skrevet, fejlSkriv = false) {
  const from = table => {
    const filtre = []
    const skriv = metode => raekker => (skrevet.push({ table, metode, raekker: [].concat(raekker) }), Promise.resolve({ data: null, error: fejlSkriv ? { message: 'netfejl' } : null }))
    const q = {
      select: () => q, limit: () => q, order: () => q,
      eq: (k, v) => (filtre.push(r => r[k] === v), q), in: (k, vs) => (filtre.push(r => vs.includes(r[k])), q),
      gt: (k, v) => (filtre.push(r => r[k] > v), q), gte: (k, v) => (filtre.push(r => r[k] >= v), q), lte: (k, v) => (filtre.push(r => r[k] <= v), q),
      upsert: skriv('upsert'), insert: skriv('insert'), update: skriv('update'), delete: skriv('delete'),
      then: (ok, fejl) => Promise.resolve({ data: (tables[table] ?? []).filter(r => filtre.every(f => f(r))), error: null }).then(ok, fejl),
    }
    return q
  }
  return { from }
}
async function aabn(t, today = '2026-12-20', fejlSkriv = false) {
  const dom = hostFixture(), root = createRoot(dom.host), skrevet = []
  t.after(async () => { await act(async () => { root.unmount(); await tick() }); dom.restore() })
  await act(async () => { root.render(h(VaelgRetter4424, { client: klient(uge(), skrevet, fejlSkriv), athleteId, today })); await tick(); await tick() })
  const tryk = async node => { await act(async () => { propsOf(node).onClick(); for (let i = 0; i < 6; i++) await tick() }) }
  await tryk(dom.host.querySelector('[data-kost-vaelg-linje]'))
  return { host: dom.host, tryk, skrevet }
}
const knapper = host => all(host, '[data-kost-omfang]').map(n => ({ tekst: n.textContent, trykket: n.getAttribute('aria-pressed') }))
const besked = host => host.querySelector('[data-kost-valgt-besked]')?.textContent

test('kostVaelgValgtTegn4482: den valgte omfangsknap har flueben og aria-pressed, den anden er fravalgt', async t => {
  const { host, tryk } = await aabn(t)
  assert.deepEqual(knapper(host), [
    { tekst: '✓ Alle dage med denne ret (man, ons, fre, søn)', trykket: 'true' },
    { tekst: 'Kun i morgen', trykket: 'false' },
  ])
  await tryk(all(host, '[data-kost-omfang]')[1])
  assert.deepEqual(knapper(host), [
    { tekst: 'Alle dage med denne ret (man, ons, fre, søn)', trykket: 'false' },
    { tekst: '✓ Kun i morgen', trykket: 'true' },
  ])
})

test('kostVaelgValgtTegn4482: efter "Vælg denne" står "Valgt og gemt til ..." først når gemningen er lykkedes', async t => {
  const { host, tryk, skrevet } = await aabn(t)
  assert.equal(besked(host), undefined)
  await tryk(host.querySelector('[data-kost-ret="1"]'))
  assert.equal(skrevet.length, 1)
  assert.equal(besked(host), 'Æg helt med rugbrød valgt og gemt til i morgen (man), alle dage: ons, fre, søn. Næste: frokost')
})

test('kostVaelgValgtTegn4482: ved fejl står en kort fejllinje, ingen "gemt", og knapperne er der igen', async t => {
  const { host, tryk } = await aabn(t, '2026-12-20', true)
  await tryk(host.querySelector('[data-kost-ret="1"]'))
  assert.equal(besked(host), undefined)
  assert.match(host.textContent, /Valget kunne ikke gemmes\. Prøv igen\./)
  assert.doesNotMatch(host.textContent, /gemt til/)
  assert.equal(all(host, '[data-kost-ret]').length, 2)
})
