// Ordre 4419 (Marc 18. dec.: "den kommer med retter som der ikke er handlet ind til"): alt, atleten får foreslået inden for
// en sendt uge, bruger kun varer fra ugens indkøb; indkøbslisten siger hvilken uge, og Ugen nævner samme uge.
// Kun syntetiske id'er og navne, faste datoer.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { all, tick, hostFixture, propsOf } from './nutrition/diaryTemplate.fixture.mjs'
import { FaellesAftensmad } from './kostplan/faelles/KostFamilie.mjs'
import { opskrift, opskrifter } from './kostplan/faelles/faellesMaaltid.mjs'
import { readUge } from './kostplan/atlet/ugeOverblikModel.mjs'
import { createApprovedShopping } from './kostplan/atlet/approvedShoppingController.mjs'
import ApprovedPlanShopping from './kostplan/atlet/ApprovedPlanShopping.mjs'
import { shoppingFixture, today as start, athleteId, tableNames } from './kostplan/atlet/approvedShopping.fixture.mjs'
import { foersteUgeInput } from './kostplan/coach/foersteUgeModel.mjs'
import { opskriftUge, aftensmadFra } from './kostplan/opskriftUge.mjs'
import { vareNoegle } from './kostplan/husstand/indkoeb.mjs'

const dag = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const uge = Array.from({ length: 7 }, (_, i) => dag(start, i))
// Sendt uge: 7 dagsplaner i træk fra 7. nov. til 13. nov. (som 3953).
const sendt = () => {
  const f = shoppingFixture()
  f.data[tableNames[1]][0].effective_from = start
  uge.slice(1).forEach((d, i) => f.plan(70200 + i, d, 'godkendt', athleteId))
  return f
}

async function monter(t, element) {
  const dom = hostFixture(), root = createRoot(dom.host)
  const lager = new Map()
  dom.globals({ localStorage: { getItem: k => lager.get(k) ?? null, setItem: (k, v) => lager.set(k, String(v)), removeItem: k => lager.delete(k) } })
  await act(async () => { root.render(element); await tick() })
  for (let i = 0; i < 6; i++) await act(async () => { await tick() })
  t.after(async () => { await act(async () => { root.unmount(); await tick() }); dom.restore() })
  return dom.host
}
const knap = (host, tekst) => all(host, 'button').find(b => b.textContent === tekst)
const klik = async n => act(async () => { propsOf(n).onClick(); await tick() })

// Husstandens fælles aftensmad: to dage i ugen har en ret, så ugens indkøb er de to retters varer.
const I_DAG = '2026-12-21'
const personerListe = [{ key: 'a', navn: 'Prøve A' }, { key: 'b', navn: 'Prøve B' }]
const aftensretter = opskrifter('aftensmad')
const varerAf = r => new Set(r.ingredients.map(i => i.foodId))
const delmaengde = (a, b) => [...a].every(x => b.has(x))

test('4419: byt ret uden mulige alternativer siger det og foreslår ikke nogen ny ret', async t => {
  const ret = aftensretter[0]
  const maaltider = [{ dato: I_DAG, slot: 'aftensmad', opskrift_id: ret.id }]
  // Ingen anden aftensret kan laves af netop den ene rets varer.
  assert.ok(aftensretter.slice(1).every(r => !delmaengde(varerAf(r), varerAf(ret))), 'prøvens forudsætning')
  const host = await monter(t, h(FaellesAftensmad, { today: I_DAG, maaltider, personerListe, client: null, kør: () => {} }))
  await klik(knap(host, 'Vælg en anden ret'))
  const valg = all(host, 'button').filter(b => b.textContent.startsWith('Vælg ') && b.textContent !== 'Vælg en anden ret')
  assert.deepEqual(valg.map(b => b.textContent), [], 'ingen ny ret foreslås')
  assert.equal(all(host, '[data-ingen-fra-indkoeb]').length, 1)
  assert.match(host.textContent, /Ingen anden ret kan laves af ugens indkøb/)
})

test('4419: byt ret med mulige alternativer viser kun retter, der kan laves af ugens indkøb', async t => {
  // To retter i ugen; en tredje ret, hvis varer alle står i de to retters varer, er et muligt alternativ.
  const par = (() => {
    for (const a of aftensretter) for (const b of aftensretter) {
      if (a === b) continue
      const har = new Set([...varerAf(a), ...varerAf(b)])
      const andre = aftensretter.filter(r => r !== a && delmaengde(varerAf(r), har))
      if (andre.length && aftensretter.some(r => !delmaengde(varerAf(r), har))) return { a, b, har }
    }
    return null
  })()
  assert.ok(par, 'kataloget har et par retter med et muligt alternativ')
  const maaltider = [{ dato: I_DAG, slot: 'aftensmad', opskrift_id: par.a.id }, { dato: dag(I_DAG, 2), slot: 'aftensmad', opskrift_id: par.b.id }]
  const host = await monter(t, h(FaellesAftensmad, { today: I_DAG, maaltider, personerListe, client: null, kør: () => {} }))
  await klik(knap(host, 'Vælg en anden ret'))
  const navne = all(host, 'button').map(b => b.textContent).filter(x => x.startsWith('Vælg ') && x !== 'Vælg en anden ret')
    .map(x => x.replace(/^Vælg /, '').replace(/ alligevel$/, ''))
  assert.ok(navne.length > 0, 'mindst ét alternativ')
  for (const navn of navne) {
    const r = aftensretter.find(x => x.name === navn)
    assert.ok(r && delmaengde(varerAf(r), par.har), `${navn} kan laves af ugens indkøb`)
    assert.notEqual(r.id, par.a.id, 'den valgte ret står ikke som alternativ')
  }
  assert.match(host.textContent, /kan laves af ugens indkøb/)
  assert.equal(opskrift(par.a.id).id, par.a.id)
})

test('4419: Ugen viser ingen retter efter den sendte uges slut (en plan, der gælder videre, er ikke handlet ind til)', async () => {
  // I dag er ugens sidste dag (fredag 13. nov.); Ugen er mandag 9. til søndag 15. nov.
  const raekker = await readUge({ client: sendt().client, athleteId, today: uge[6] })
  assert.ok(raekker)
  const efter = raekker.filter(r => r.date > uge[6])
  assert.deepEqual(efter.map(r => r.date), ['2026-11-14', '2026-11-15'])
  for (const r of efter) assert.equal(r.maaltider.length, 0, `${r.date} har ingen retter`)
  assert.ok(raekker.filter(r => r.date <= uge[6]).every(r => r.maaltider.length > 0), 'ugens egne dage har retter')
  assert.deepEqual(raekker.sendtUge, uge, 'Ugen kender den sendte uge')
})

test('4419: indkøbslisten siger hvilken uge den gælder, den samme uge som Ugen', async t => {
  const c = createApprovedShopping({ enabled: true, client: sendt().client, athleteId, today: uge[3] })
  try { assert.equal(await c.load(), true); assert.deepEqual(c.snapshot().uge, uge) } finally { c.dispose() }
  const host = await monter(t, h(ApprovedPlanShopping, { enabled: true, athleteId, today: uge[3], client: sendt().client, clipboard: { writeText() {} } }))
  const overskrift = all(host, 'h2').map(n => n.textContent)
  assert.ok(overskrift.includes('Indkøb 7. til 13. nov.'), overskrift.join(' | '))
})

test('4419: koblet aftensmad: den koblede atlets uge har samme aftensmad, og alle dens varer står på egen indkøbsliste', () => {
  const lav = (id, kcal, protein, kg, opts) => {
    const athlete = { id, kcal_target: kcal, protein_target: protein, bodyweight: kg, goal: 'cut' }
    const { ind, praef } = foersteUgeInput({ athlete, praefRow: { athlete_id: id, kan_lide: [], ikke_lide: [], allergier: [], allergi_ord: [], budget_uge: 1500, tid_pr_dag: 60, maaltider: 5 }, today: '2026-12-14' })
    return opskriftUge(ind, praef, opts)
  }
  const foerste = lav('44190000-0000-4000-8000-00000000a001', 2200, 150, 80)
  const aftensmad = aftensmadFra(foerste.ugeplan)
  const anden = lav('44190000-0000-4000-8000-00000000a002', 1700, 120, 62, { aftensmad })
  const noegler = new Set(anden.indkoeb.map(r => r.key))
  for (const d of anden.ugeplan.days) {
    const m = d.meals.find(x => x.name === 'Aftensmad')
    assert.equal(m.opskrift_id, aftensmad[d.date], `${d.date}: samme aftensmad`)
    for (const i of opskrift(m.opskrift_id).ingredients) assert.ok(noegler.has(vareNoegle(i)), `${d.date}: ${vareNoegle(i)} står på indkøbslisten`)
    assert.ok(anden.indkoeb.some(r => r.maaltider?.includes(m.opskrift_id)), `${d.date}: retten er talt med i indkøbet`)
  }
})
