// Ordre 4424 (Marc 18. dec.: "kan vi lave en bedre måde / interfase hvor atleten måske kunne ønske måltider mere
// effektivt og evt selv vælge fx mellem 2 til 3 måltider"). Atleten vælger næste uges retter med få tryk, indkøbslisten
// laves af valgene, ønsker ligger bag én knap, og coachen ser "Valgt" eller "Ikke valgt endnu". Syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { FOODS } from '../foedevarer/index.mjs'
import { supportedFoodSnapshot } from '../sqlSnapshot.mjs'
import { all, propsOf, tick, button, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'
import VaelgRetter4424 from './VaelgRetter4424.mjs'
import * as model from './vaelgModel4424.mjs'
import { VAELG_LINJE, RET_VALG, vaelgSkridt, alleValgt, kanVaelge, indkoebAfVaelg, medValg, retNavn } from './vaelgModel4424.mjs'
import { kostValgLinjer } from '../../coach/kostValg4424.mjs'

const athleteId = '44240000-0000-4000-8000-0000000000a1', today = '2026-12-19'
const snap = name => supportedFoodSnapshot(FOODS.find(f => f.name === name))
const meal = (name, varer) => ({ name, portions: varer.map(([n, g]) => ({ grams: g, food: snap(n) })) })
const morgen = [meal('Morgenmad', [['Skyr naturel', 250], ['Havregryn', 60]]), meal('Morgenmad', [['Æg helt', 150], ['Rugbrød', 80]])]
const aften = [meal('Aftensmad', [['Laks fersk', 180], ['Ris kogt', 250], ['Broccoli', 150]]),
  meal('Aftensmad', [['Kyllingebryst', 180], ['Pasta kogt', 250], ['Gulerod', 100]]),
  meal('Aftensmad', [['Hakket oksekød 8%', 160], ['Kartofler kogte', 300], ['Ærter frosne', 100]])]
const dato = i => `2026-12-${String(21 + i).padStart(2, '0')}`
// Ugen: 7 dage, to dagtyper (træning man/ons/fre/søn, hvile tir/tor/lør), morgenmad 2 retter og aftensmad 3 retter.
function uge() {
  const plans = [], versions = [], alternativer = []
  for (let i = 0; i < 7; i++) {
    const p = `p${i}`, v = `v${i}`, dagtype = i % 2
    plans.push({ id: p, athlete_id: athleteId, valid_from: dato(i), status: 'godkendt' })
    versions.push({ id: v, plan_id: p, version_no: 1, meals: [morgen[0], aften[0]] })
    morgen.forEach((m, k) => alternativer.push({ version_id: v, dagtype, maaltid_nr: 0, alternativ_nr: k, meal: m, created_at: '2026-12-18T20:00:00Z' }))
    aften.forEach((m, k) => alternativer.push({ version_id: v, dagtype, maaltid_nr: 1, alternativ_nr: k, meal: m, created_at: '2026-12-18T20:00:00Z' }))
  }
  return { kostplan_v1_plans: plans, kostplan_v1_versions: versions, kost_valg_v1_alternativer: alternativer, kost_valg_v1_valg: [], kost_oensker_v1: [] }
}
// Lille læse/skrive-klient i hukommelsen (select, eq, in, gt, lte, order, limit, upsert, insert).
function klient(tables) {
  const skrevet = []
  const from = table => {
    const filtre = []
    const q = {
      select: () => q, limit: () => q, order: () => q,
      eq: (k, v) => (filtre.push(r => r[k] === v), q), in: (k, vs) => (filtre.push(r => vs.includes(r[k])), q),
      gt: (k, v) => (filtre.push(r => r[k] > v), q), gte: (k, v) => (filtre.push(r => r[k] >= v), q), lte: (k, v) => (filtre.push(r => r[k] <= v), q),
      upsert(rows) {
        skrevet.push({ table, rows })
        for (const r of rows) {
          const i = tables[table].findIndex(x => x.version_id === r.version_id && x.maaltid_nr === r.maaltid_nr)
          if (i >= 0) tables[table][i] = r; else tables[table].push(r)
        }
        return Promise.resolve({ data: null, error: null })
      },
      insert(row) { skrevet.push({ table, rows: [row] }); tables[table].push(row); return Promise.resolve({ data: null, error: null }) },
      then: (ok, fejl) => Promise.resolve({ data: (tables[table] ?? []).filter(r => filtre.every(f => f(r))), error: null }).then(ok, fejl),
    }
    return q
  }
  return { from, skrevet }
}
const dage = t => t.kostplan_v1_versions.map((v, i) => ({ athleteId, date: dato(i), versionId: v.id, meals: v.meals }))

test('4424 model: ét skridt pr. dagtype og måltid, kort med navn, 3 varer og kcal/protein', () => {
  const t = uge(), skridt = vaelgSkridt(dage(t), t.kost_valg_v1_alternativer, [])
  assert.equal(skridt.length, 4, '2 dagtyper x 2 måltider, ikke 7 dage')
  assert.deepEqual(skridt.map(s => s.alts.length), [2, 3, 2, 3])
  assert.equal(skridt[0].dageTekst, 'man, ons, fre, søn')
  assert.deepEqual(skridt[0].versionIds, ['v0', 'v2', 'v4', 'v6'])
  const laks = skridt[1].alts[0]
  assert.equal(laks.navn, retNavn(aften[0]))
  assert.match(laks.navn, /^Laks fersk med /)
  assert.equal(laks.varer.length, 3)
  assert.ok(laks.kcal > 300 && laks.protein > 20)
  assert.equal(alleValgt(skridt), false)
  assert.equal(kanVaelge(dage(t), today), true)
  // 4453: hver dag låses, når den starter; først når ugens sidste dag er startet, er der intet at vælge.
  assert.equal(kanVaelge(dage(t), '2026-12-21'), true, 'resten af ugen kan vælges (4453)')
  assert.equal(kanVaelge(dage(t), '2026-12-27'), false, 'låst når ugens sidste dag er startet')
})

test('4424 model: indkøbslisten laves af valgene, og I dag og Indkøb får den valgte ret (medValg)', async () => {
  const t = uge()
  const foer = indkoebAfVaelg(dage(t), t.kost_valg_v1_alternativer, []).map(v => v.name)
  assert.ok(foer.includes('Laks fersk') && !foer.includes('Kyllingebryst'))
  const valg = ['v0', 'v1', 'v2', 'v3', 'v4', 'v5', 'v6'].map(version_id => ({ version_id, maaltid_nr: 1, alternativ_nr: 1 }))
  const efter = indkoebAfVaelg(dage(t), t.kost_valg_v1_alternativer, valg)
  assert.ok(efter.some(v => v.name === 'Kyllingebryst' && v.gram === 7 * 180))
  assert.ok(!efter.some(v => v.name === 'Laks fersk'))
  t.kost_valg_v1_valg.push(...valg)
  const v = await medValg(klient(t), { id: 'v3', meals: [morgen[0], aften[0]] })
  assert.equal(v.meals[1].portions[0].food.name, 'Kyllingebryst')
  const fejl = { from: () => { throw Error('ingen tabel') } }
  assert.equal((await medValg(fejl, { id: 'v3', meals: [aften[0]] })).meals[0], aften[0], 'uden tabellen er dagen uændret')
})

async function monter(t, tabeller) {
  const dom = hostFixture(), root = createRoot(dom.host), c = klient(tabeller)
  t.after(async () => { await act(async () => { root.unmount(); await tick() }); dom.restore() })
  await act(async () => { root.render(h(VaelgRetter4424, { client: c, athleteId, today })); await tick(); await tick() })
  const tryk = async node => { assert.ok(node); await act(async () => { await propsOf(node).onClick(); for (let i = 0; i < 6; i++) await tick() }) }
  return { host: dom.host, c, tryk }
}

test('4424 skærm: linjen åbner valget, ét tryk pr. måltid, Færdig viser indkøbslisten, linjen forsvinder', async t => {
  const tabeller = uge(), { host, c, tryk } = await monter(t, tabeller)
  const linje = host.querySelector('[data-kost-vaelg-linje]')
  assert.ok(linje && linje.textContent.startsWith(VAELG_LINJE))
  await tryk(linje)
  let tryks = 0
  for (const nr of [1, 2, 0, 1]) {
    const kort = all(host, '[data-kost-ret]')
    assert.ok(kort.length === 2 || kort.length === 3, 'to til tre kort side om side')
    assert.match(kort[0].textContent, /kcal · \d+ g protein/)
    await tryk(kort[nr]); tryks++
  }
  assert.equal(tryks, 4, 'hele ugen på 4 tryk (dagtyper, ikke 7 dage)')
  // Hvert tryk gemmer valget for alle dage med samme dagtype.
  assert.equal(c.skrevet.filter(s => s.table === 'kost_valg_v1_valg').length, 4)
  assert.equal(tabeller.kost_valg_v1_valg.length, 14)
  const faerdig = host.querySelector('[data-kost-vaelg-faerdig]')
  assert.ok(faerdig, 'Færdig viser indkøbslisten')
  assert.match(faerdig.textContent, /Hakket oksekød 8% 640 g/, 'træningsdagenes valgte ret, 4 dage x 160 g')
  assert.match(faerdig.textContent, /Æg helt 600 g/)
  assert.match(faerdig.textContent, /Kyllingebryst 540 g/)
  await tryk(button(host, 'Færdig'))
  assert.equal(host.querySelector('[data-kost-vaelg-linje]'), null, 'linjen forsvinder, når alt er valgt')
  const ret = host.querySelector('[data-kost-vaelg-ret]')
  assert.equal(ret.textContent, RET_VALG)
  // Gå tilbage og ændre, indtil ugen starter.
  await tryk(ret)
  await tryk(host.querySelector('[data-kost-vaelg-aendr]'))
  await tryk(all(host, '[data-kost-ret]')[0])
  assert.equal(tabeller.kost_valg_v1_valg.find(v => v.version_id === 'v0' && v.maaltid_nr === 0).alternativ_nr, 0)
})

test('4424 skærm: Ønsk en ret og Vil ikke have ligger bag én knap og gemmer atletens ønsker', async t => {
  const tabeller = uge(), { host, tryk } = await monter(t, tabeller)
  await tryk(host.querySelector('[data-kost-vaelg-linje]'))
  assert.equal(host.querySelector('[data-kost-oensker]'), null)
  await tryk(host.querySelector('[data-kost-oensker-knap]'))
  await tryk(host.querySelector('[data-kost-vil-ikke="Havregryn"]'))
  assert.deepEqual(tabeller.kost_oensker_v1, [{ athlete_id: athleteId, slags: 'vil_ikke', varer: ['Havregryn'] }])
  assert.match(host.textContent, /Sendt til din coach/)
})

test('4424 skærm: ingen linje uden retter at vælge', async t => {
  const tom = uge(); tom.kost_valg_v1_alternativer = []
  assert.equal((await monter(t, tom)).host.textContent, '')
})

test('4424 skærm: ingen linje, når ugen er startet', async t => {
  // 4453: ugen startede i går; de kommende dage (fra i morgen) kan stadig vælges, i dag er låst.
  const startet = uge(); startet.kostplan_v1_plans.forEach((p, i) => { p.valid_from = `2026-12-${String(18 + i).padStart(2, '0')}` })
  assert.match((await monter(t, startet)).host.textContent, /^Vælg dine retter fra i morgen og frem/)
})

test('4424 skærm: ingen linje, når ugens sidste dag er i dag (4453)', async t => {
  const slut = uge(); slut.kostplan_v1_plans.forEach((p, i) => { p.valid_from = `2026-12-${String(13 + i).padStart(2, '0')}` })
  assert.equal((await monter(t, slut)).host.textContent, '')
})

test('4424 skærm: slutter den gamle uge i dag, står linjen fra i morgen', async t => {
  // Den gamle uge slutter i dag, og næste uge starter i morgen: linjen står.
  const skifte = uge(); skifte.kostplan_v1_plans.push({ id: 'pg', athlete_id: athleteId, valid_from: today, status: 'godkendt' })
  skifte.kostplan_v1_versions.push({ id: 'vg', plan_id: 'pg', version_no: 1, meals: [morgen[0], aften[0]] })
  aften.forEach((m, k) => skifte.kost_valg_v1_alternativer.push({ version_id: 'vg', dagtype: 0, maaltid_nr: 1, alternativ_nr: k, meal: m, created_at: '2026-12-18T20:00:00Z' }))
  skifte.kostplan_v1_plans.forEach(p => { if (p.id !== 'pg') p.valid_from = `2026-12-${String(20 + Number(p.id.slice(1))).padStart(2, '0')}` })
  assert.match((await monter(t, skifte)).host.textContent, /Vælg dine retter fra i morgen og frem/)
})

test('4424 coach: én linje pr. atlet, "Ikke valgt endnu" eller "Valgt", og atletens ønsker', () => {
  const t = uge(), u = { dage: dage(t), alternativer: t.kost_valg_v1_alternativer, valg: [] }
  assert.deepEqual(kostValgLinjer(model, u, [], [athleteId, 'anden']), { [athleteId]: 'Retter til næste uge: Ikke valgt endnu' })
  const alle = t.kostplan_v1_versions.flatMap(v => [0, 1].map(maaltid_nr => ({ version_id: v.id, maaltid_nr, alternativ_nr: 1 })))
  const oensker = [{ athlete_id: athleteId, slags: 'tekst', tekst: 'gerne laks i ovn' }, { athlete_id: athleteId, slags: 'vil_ikke', varer: ['Havregryn'] }]
  assert.equal(kostValgLinjer(model, { ...u, valg: alle }, oensker, [athleteId])[athleteId],
    'Retter til næste uge: Valgt · Kost: ønsker gerne laks i ovn · vil ikke have Havregryn')
})
