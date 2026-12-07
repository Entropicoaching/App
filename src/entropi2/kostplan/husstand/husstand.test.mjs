import test from 'node:test'
import assert from 'node:assert/strict'
import { tjekMaaltid, DANSKE_DAGLIGVARER } from '../realisme.mjs'
import { FOODS } from '../foedevarer/index.mjs'
import { MORGENMAD, FROKOST, FOER_TRAENING, AFTENSNACK, AFTENSMAD, AFTENSMAD_VINTER, HUSSTAND_OPSKRIFTER } from './opskrifter.mjs'
import { bygPlan, gentagneAftensmaaltider, SLOTS, portion } from './plan.mjs'
import { bygIndkoeb, PAKNINGER, vareNoegle } from './indkoeb.mjs'
import { lavMenu14, lavMenuUge34, AFTEN_14, AFTEN_UGE34 } from './menu.mjs'
import { STYRKE_ANBEFALINGER, drikkeForslag } from './anbefalinger.mjs'
import { proteinForslag } from '../anbefalinger.mjs'

// Syntetiske løftere; ingen rigtige atletdata.
const ford = { morgenmad: [0.24, 0.20], frokost: [0.22, 0.22], 'foer-traening': [0.14, 0.14], aftensmad: [0.28, 0.24], aftensnack: [0.12, 0.20] }
const STOR = { id: 'a', kcal: { traening: 3300, hvile: 2950 }, protein: 195, fedtMinG: 66, dagtype: d => d.ugedag === 'Søndag' ? 'hvile' : 'traening', fordeling: () => ford }
const LILLE = { id: 'b', kcal: { traening: 2200, hvile: 2000 }, protein: 140, fedtMinG: 50, dagtype: d => d.ugedag === 'Søndag' ? 'hvile' : 'traening', fordeling: () => ford }
const MENU = lavMenu14(new Date(Date.UTC(2030, 0, 7)))
const PLAN = bygPlan(MENU, [STOR, LILLE])
const byId = new Map(FOODS.map(food => [food.id, food]))

test('14 forskellige aftensmåltider fra mindst 5 køkkener, og ingen gentages', () => {
  assert.equal(AFTENSMAD.length, 14)
  assert.equal(new Set(AFTEN_14).size, 14)
  assert.deepEqual(gentagneAftensmaaltider(MENU), [])
  assert.ok(new Set(AFTENSMAD.map(r => r.koekken)).size >= 5)
})

test('mindst 3 varianter af morgenmad, frokost og mellemmåltider; hverdagsaftensmad højst 30 minutter', () => {
  for (const list of [MORGENMAD, FROKOST, FOER_TRAENING, AFTENSNACK]) assert.ok(list.length >= 3)
  for (const dag of MENU) if (!['Lørdag', 'Søndag'].includes(dag.ugedag)) {
    assert.ok(AFTENSMAD.find(r => r.id === dag.menu.aftensmad).minutter <= 30, dag.menu.aftensmad)
  }
  for (const r of FROKOST) assert.equal(r.madpakke, true)
  for (const r of AFTENSMAD) assert.ok(r.holdbarDage >= 2, r.id)
})

test('alle opskrifter i grundmængde og alle planlagte portioner består realismeprøven', () => {
  for (const r of HUSSTAND_OPSKRIFTER) assert.deepEqual(tjekMaaltid({ items: r.ingredients }).problemer, [], r.id)
  for (const dag of PLAN) for (const p of Object.values(dag.personer)) for (const slot of SLOTS) {
    const m = p.maaltider[slot]
    const result = tjekMaaltid({ items: m.items, declared: m.totals })
    assert.deepEqual(result.problemer, [], `${dag.dato} ${slot} ${m.recipeId}`)
  }
})

test('hver dag rammer energi inden for 5 %, protein inden for -5/+10 % og fedtgulvet', () => {
  for (const dag of PLAN) for (const [id, p] of Object.entries(dag.personer)) {
    assert.ok(p.ok, `${dag.dato} ${id} ${JSON.stringify(p.afvigelse)} fedt ${p.total.fat}`)
  }
})

test('samme ret: den største portion har aldrig mindre kød, mejeri eller grønt end den mindste', () => {
  for (const dag of PLAN) for (const slot of SLOTS) {
    const a = dag.personer.a.maaltider[slot], b = dag.personer.b.maaltider[slot]
    const r = HUSSTAND_OPSKRIFTER.find(x => x.id === a.recipeId)
    for (const [n, item] of a.items.entries()) if (item.foodId !== r.flex && item.foodId !== r.fedtflex) {
      assert.ok(item.grams >= b.items[n].grams, `${dag.dato} ${slot} ${item.name}`)
    }
  }
})

test('protein fordeles på mindst 4 måltider med mindst 0,25 g/kg-niveau (20 g) hver', () => {
  for (const dag of PLAN) for (const p of Object.values(dag.personer)) {
    const med = SLOTS.filter(slot => p.maaltider[slot].totals.protein >= 20)
    assert.ok(med.length >= 4, dag.dato)
  }
})

test('indkøbslisten dækker hver gram i hver portion, og alle varer har pakning og afdeling', () => {
  for (const uge of [1, 2]) {
    const dage = PLAN.filter(d => d.uge === uge)
    const liste = bygIndkoeb(dage)
    const behov = new Map()
    for (const dag of dage) for (const p of Object.values(dag.personer)) for (const slot of SLOTS) for (const item of p.maaltider[slot].items) {
      behov.set(vareNoegle(item), (behov.get(vareNoegle(item)) ?? 0) + item.grams)
    }
    for (const [key, gram] of behov) {
      const row = liste.find(r => r.key === key)
      assert.ok(row, key)
      assert.ok(row.daekketGram + 1e-6 >= gram, key)
      assert.ok(row.afdeling && row.afdeling !== 'Øvrige', key)
    }
  }
  for (const r of HUSSTAND_OPSKRIFTER) for (const item of r.ingredients) assert.ok(PAKNINGER[vareNoegle(item)], vareNoegle(item))
})

test('portionen skaleres op for en stor løfter uden at forlade portionsgrænserne', () => {
  const r = AFTENSMAD[0]
  const stor = portion(r, { kcal: 1000, protein: 50 })
  assert.deepEqual(stor.problemer, [])
  for (const item of stor.items) {
    const g = DANSKE_DAGLIGVARER[byId.get(item.foodId).name]
    assert.ok(item.grams >= g.minGram && item.grams <= g.maxGram)
  }
  assert.ok(Math.abs(stor.totals.kcal - 1000) / 1000 < 0.05)
})

test('anbefalingerne har kilde ved hvert tal og passer i appens format', () => {
  const a = STYRKE_ANBEFALINGER
  for (const key of ['protein', 'proteinPrMaaltid', 'proteinFoerSoevn', 'fedt', 'kulhydrat', 'vaeske']) assert.match(a[key].kilde, /doi:10\./)
  assert.match(a.energi.bulk.kilde, /doi:10\.3390\/sports7070154/)
  assert.deepEqual(proteinForslag(90, a), { minG: 144, maxG: 198, kilde: a.protein.kilde })
  assert.equal(drikkeForslag({ koen: 'mand', traeningstimer: 1.5 }).ml, 2800)
  assert.equal(drikkeForslag({ koen: 'kvinde' }).ml, 1600)
  assert.equal(drikkeForslag({}), null)
})

// Uge 3 og 4 (ordre 96): fortsætter efter de første 14 dage med nye vinterretter.
const MENU34 = lavMenuUge34(new Date(Date.UTC(2030, 0, 21)))
const PLAN34 = bygPlan(MENU34, [STOR, LILLE])

test('uge 3 og 4: 14 nye aftensretter, ingen fra uge 1 og 2, og fortsat rotation', () => {
  assert.equal(AFTENSMAD_VINTER.length, 14)
  assert.deepEqual(new Set(AFTEN_UGE34), new Set(AFTENSMAD_VINTER.map(r => r.id)))
  for (const id of AFTEN_UGE34) assert.ok(!AFTEN_14.includes(id), id)
  assert.deepEqual(gentagneAftensmaaltider([...MENU, ...MENU34]), [])
  assert.ok(new Set(AFTENSMAD_VINTER.map(r => r.koekken)).size >= 8)
  assert.deepEqual(MENU34.map(d => d.nr), Array.from({ length: 14 }, (_, i) => i + 15))
  assert.deepEqual(MENU34.map(d => d.uge), [3, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4, 4, 4, 4])
  for (const dag of MENU34) {
    if (!['Lørdag', 'Søndag'].includes(dag.ugedag)) assert.ok(AFTENSMAD_VINTER.find(r => r.id === dag.menu.aftensmad).minutter <= 30, dag.menu.aftensmad)
    if (dag.rester) assert.equal(dag.menu.frokost, MENU34[dag.nr - 16].menu.aftensmad)
  }
  for (const r of AFTENSMAD_VINTER) assert.ok(r.holdbarDage >= 2, r.id)
  // Uge 1 og 2 er uændrede af omlægningen.
  assert.equal(MENU[13].menu.aftensmad, 'hh-torsk-rodfrugter')
  assert.equal(MENU[1].menu.frokost, 'hh-bolognese')
})

test('uge 3 og 4: alle portioner består realismeprøven, dagsmålene og den samme rets rækkefølge', () => {
  for (const dag of PLAN34) for (const [id, p] of Object.entries(dag.personer)) {
    assert.ok(p.ok, `${dag.dato} ${id} ${JSON.stringify(p.afvigelse)} fedt ${p.total.fat}`)
    for (const slot of SLOTS) {
      const m = p.maaltider[slot]
      assert.deepEqual(tjekMaaltid({ items: m.items, declared: m.totals }).problemer, [], `${dag.dato} ${slot} ${m.recipeId}`)
    }
  }
  for (const dag of PLAN34) for (const slot of SLOTS) {
    const a = dag.personer.a.maaltider[slot], b = dag.personer.b.maaltider[slot]
    const r = HUSSTAND_OPSKRIFTER.find(x => x.id === a.recipeId)
    for (const [n, item] of a.items.entries()) if (item.foodId !== r.flex && item.foodId !== r.fedtflex) assert.ok(item.grams >= b.items[n].grams, `${dag.dato} ${slot} ${item.name}`)
  }
})

test('uge 3 og 4: indkøbslisten dækker hver gram og har afdeling til hver vare', () => {
  for (const uge of [3, 4]) {
    const dage = PLAN34.filter(d => d.uge === uge)
    assert.equal(dage.length, 7)
    const liste = bygIndkoeb(dage)
    for (const dag of dage) for (const p of Object.values(dag.personer)) for (const slot of SLOTS) for (const item of p.maaltider[slot].items) {
      const row = liste.find(r => r.key === vareNoegle(item))
      assert.ok(row && row.afdeling !== 'Øvrige', vareNoegle(item))
    }
    for (const row of liste) assert.ok(row.daekketGram + 1e-6 >= row.behovGram, row.key)
  }
})

// Ordre 109: hullerne i mikronæringen. Mindst cirka 200 g fed fisk om ugen til begge
// (kostrådene), og jernrige kerner i stedet for mandler.
test('hver uge har mindst 180 g fed fisk pr. person (syntetisk lille løfter), og kernerne er græskarkerner', () => {
  const FED_FISK = new Set(['Laks fersk', 'Laks røget', 'Makrel i tomat'])
  const dage = bygPlan([...lavMenu14(new Date(Date.UTC(2030, 0, 7))), ...lavMenuUge34(new Date(Date.UTC(2030, 0, 21)))], [STOR, LILLE])
  for (const uge of [1, 2, 3, 4]) for (const id of ['a', 'b']) {
    const gram = dage.filter(d => d.uge === uge).flatMap(d => SLOTS.flatMap(s => d.personer[id].maaltider[s].items))
      .filter(item => FED_FISK.has(item.name)).reduce((sum, item) => sum + item.grams, 0)
    assert.ok(gram >= 180, `uge ${uge} ${id}: ${gram} g`)
  }
  assert.ok(!HUSSTAND_OPSKRIFTER.some(r => r.ingredients.some(i => byId.get(i.foodId).name === 'Mandler')))
  assert.ok(HUSSTAND_OPSKRIFTER.some(r => r.ingredients.some(i => byId.get(i.foodId).name === 'Græskarkerner')))
})

// Ordre 3214 (F3185 fund 9): svind for løg, gulerod, tomat og champignon.
const indkoebAf = (key, grams) => {
  const maaltid = { recipeId: 'prøve', items: [{ vare: key, name: key, grams }] }
  const tom = { recipeId: 'tom', items: [] }
  const maaltider = Object.fromEntries(SLOTS.map(slot => [slot, tom]))
  maaltider.aftensmad = maaltid
  return bygIndkoeb([{ personer: { a: { maaltider } } }]).find(r => r.key === key)
}

test('svind: 980 g løg giver 2 poser, 900 g giver 1', () => {
  assert.equal(indkoebAf('Løg', 980).antal, 2)
  assert.equal(indkoebAf('Løg', 900).antal, 1)
})

test('svind: gulerod 1,1, tomat og champignon 1,05 rundes op til nok pakker', () => {
  assert.equal(indkoebAf('Gulerod', 980).antal, 2)
  assert.equal(indkoebAf('Gulerod', 900).antal, 1)
  assert.equal(indkoebAf('Tomat', 480).antal, 2)
  assert.equal(indkoebAf('Tomat', 470).antal, 1)
  assert.equal(indkoebAf('Champignon', 240).antal, 2)
  assert.equal(indkoebAf('Champignon', 237).antal, 1)
})

test('3224: pakninger i ml regnes med massefylde, ikke som gram', () => {
  assert.equal(PAKNINGER['Soja sauce'].ml, 150)
  assert.ok(Math.abs(PAKNINGER['Soja sauce'].g - 172.5) < 1e-9)
  assert.equal(PAKNINGER['Olivenolie'].g, 460)
  assert.equal(PAKNINGER['Rapsolie'].g, 920)
  for (const [navn, pak] of Object.entries(PAKNINGER)) {
    if (pak.ml) assert.ok(Math.abs(pak.g - pak.ml * pak.massefylde) < 1e-9, navn)
  }
  // 160 g soja fylder mere end én pakke på 150 ml (172,5 g), 172 g gør ikke.
  const dag = (gram) => [{ personer: { p: { maaltider: Object.fromEntries(SLOTS.map((s, i) => [s, { recipeId: 'x' + s,
    items: i === 0 ? [{ vare: 'Soja sauce', name: 'Soja sauce', grams: gram }] : [] }])) } } }]
  assert.equal(bygIndkoeb(dag(172)).find(r => r.key === 'Soja sauce').antal, 1)
  assert.equal(bygIndkoeb(dag(173)).find(r => r.key === 'Soja sauce').antal, 2)
})
