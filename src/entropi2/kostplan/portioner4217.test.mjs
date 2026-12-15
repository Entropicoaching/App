// Ordre 4217 (Marc 15. dec.): realistiske portioner. "30 g havregryn med 250 ml mælk" og "250 g skyr med 200 g
// havregryn" må ikke kunne opstå i banken, i coachens Generér, i skillens lav-uge, i husstandsplanen eller i
// atletens fri-pulje-skalering. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { FOODS } from './foedevarer/index.mjs'
import { tjekMaaltid } from './realisme.mjs'
import { tjekPortioner, skalerMaaltid, rundPortion, portionSpaend } from './portioner.mjs'
import { RECIPES } from './opskrifter/recipes.mjs'
import { ALLE_OPSKRIFTER } from './husstand/opskrifter.mjs'
import { bygPlan, SLOTS } from './husstand/plan.mjs'
import { lavMenu14 } from './husstand/menu.mjs'
import { generateGramPlan } from './generator/index.mjs'
import { skalerMaaltider } from './friPulje.mjs'
import { OpskriftPlads } from './atlet/UgeDage.mjs'
import { lavUge } from '../../../scripts/kostplan/lav-uge.mjs'

const byName = new Map(FOODS.map(food => [food.name, food]))
const byId = new Map(FOODS.map(food => [food.id, food]))
const vare = (name, grams) => ({ foodId: byName.get(name).id, grams })
const navnPaa = id => byId.get(id)?.name ?? decodeURIComponent(String(id).replace(/^local:/, ''))
const BANK = [...RECIPES.map(r => ['coach', r]), ...ALLE_OPSKRIFTER.map(r => ['husstand', r])]

test('4217: Marcs to eksempler brydes af portionsreglerne, men realismeprøven alene lod det første passere', () => {
  const havreMaelk = [vare('Havregryn', 30), vare('Mælk minimælk', 250)]
  const skyrHavre = [vare('Skyr naturel', 250), vare('Havregryn', 200)]
  assert.deepEqual(tjekMaaltid({ items: havreMaelk }).problemer, [])
  assert.ok(tjekPortioner(havreMaelk).some(p => p.startsWith('Havregryn 30 g')))
  assert.ok(tjekPortioner(havreMaelk).some(p => p.startsWith('Mælk minimælk 250 g passer ikke')))
  assert.ok(tjekPortioner(skyrHavre).some(p => p.startsWith('Havregryn 200 g')))
  assert.deepEqual(tjekPortioner([vare('Havregryn', 80), vare('Mælk minimælk', 200)]), [])
})

test('4217: spændene i ordren (havregryn 50 til 100, skyr 150 til 300, mælk 2 til 3 gange grynene)', () => {
  assert.deepEqual(portionSpaend('Havregryn'), { min: 50, max: 100 })
  assert.deepEqual(portionSpaend('Skyr naturel'), { min: 150, max: 300 })
  assert.ok(tjekPortioner([vare('Havregryn', 60), vare('Mælk minimælk', 110)]).length === 1)
  assert.ok(tjekPortioner([vare('Havregryn', 60), vare('Mælk minimælk', 190)]).length === 1)
  for (const [g, rund] of [[42, 40], [43, 45], [104, 100], [126, 130], [3, 5]]) assert.equal(rundPortion(g), rund)
})

test('4217: intet måltid i opskriftbanken bryder portionsreglerne', () => {
  for (const [bank, r] of BANK) assert.deepEqual(tjekPortioner(r.ingredients), [], `${bank} ${r.id}`)
})

test('4217: alle måltider skaleret fra 1.500 til 4.000 kcal pr. dag holder sig inden for spændene, i hele tal på 5 eller 10 g', () => {
  for (const [bank, r] of BANK) for (let dag = 1500; dag <= 4000; dag += 250) for (const andel of [0.1, 0.2, 0.3, 0.4]) {
    const s = skalerMaaltid(r.ingredients, dag * andel)
    assert.deepEqual(tjekPortioner(s.items), [], `${bank} ${r.id} ${dag} ${andel}`)
    for (const item of s.items) assert.equal(item.grams % (item.grams < 100 ? 5 : 10), 0, `${r.id} ${item.name} ${item.grams}`)
  }
})

test('4217: hele måltidet skaleres i forhold; for lidt giver et tilbehør, for meget fjerner et', () => {
  const grod = [vare('Havregryn', 60), vare('Mælk minimælk', 150), vare('Blåbær', 100)]
  const lidt = skalerMaaltid(grod, 1200)
  assert.ok(lidt.items.find(i => i.name === 'Havregryn').grams <= 100)
  assert.ok(lidt.tilfoejet.length > 0, 'tilbehør lagt til')
  assert.ok(Math.abs(lidt.rest) < 0.15 * 1200)
  const meget = skalerMaaltid([vare('Skyr naturel', 250), vare('Havregryn', 60), vare('Banan', 120), vare('Mandler', 20)], 330)
  assert.ok(meget.fjernet.length > 0, 'tilbehør fjernet')
  assert.deepEqual(tjekPortioner(meget.items), [])
  const lige = skalerMaaltid(grod, 2 * (60 * 3.7 + 150 * 0.36 + 100 * 0.5) * 0.75)
  const g = Object.fromEntries(lige.items.map(i => [i.name, i.grams]))
  assert.ok(g['Mælk minimælk'] >= 2 * g.Havregryn && g['Mælk minimælk'] <= 3 * g.Havregryn)
})

test('4217: coachens Generér foreslår ikke 200 g havregryn til en stor morgenmad', () => {
  for (const kcal of [800, 1200, 1600]) {
    const plan = generateGramPlan({ targets: { kcal, protein: 60, carb: Math.round(kcal * 0.55 / 4), fat: 15 }, mealCount: 1, meals: [{ id: 'm', name: 'Morgenmad', items: [] }] })
    for (const item of plan.meals?.[0]?.items ?? []) {
      const s = portionSpaend(navnPaa(item.foodId))
      if (s) assert.ok(item.grams >= s.min && item.grams <= s.max, `${kcal}: ${navnPaa(item.foodId)} ${item.grams} g`)
    }
  }
})

test('4217: skillens lav-uge giver havregrød med 50 til 100 g gryn og 2 til 3 gange så meget mælk', () => {
  const dag = [{ name: 'Morgenmad', items: ['Havregryn', 'Mælk minimælk', 'Skyr naturel', 'Banan'] },
    { name: 'Frokost', items: ['Rugbrød', 'Kyllingebryst', 'Agurk', 'Tomat'] },
    { name: 'Mellemmåltid', items: ['Skyr naturel', 'Mandler', 'Æble'] },
    { name: 'Aftensmad', items: ['Ris kogt', 'Laks fersk', 'Broccoli', 'Olivenolie'] }]
  for (const kcal of [2000, 2300]) {
    const fat = Math.round(0.3 * kcal / 9 / 5) * 5
    const { ugeplan } = lavUge({ athleteId: '33333333-3333-4333-8333-333333333333', goal: 'vedligehold', intensity: 0.5,
      rationale: 'Syntetisk kostklient.', basisAsOf: '2026-12-15', targets: { kcal, protein: 130, as_of: '2026-12-15' },
      fat, carb: Math.round((kcal - 520 - 9 * fat) / 4 / 5) * 5, start: '2026-12-21', dagtyper: [dag] })
    for (const d of ugeplan.days) for (const m of d.meals)
      assert.deepEqual(tjekPortioner(m.portions.map(p => ({ name: navnPaa(p.foodId), grams: p.grams }))), [], `${kcal} ${d.date} ${m.name}`)
  }
})

test('4217: husstandsplanens portioner holder sig inden for spændene', () => {
  const ford = { morgenmad: [0.24, 0.20], frokost: [0.22, 0.22], 'foer-traening': [0.14, 0.14], aftensmad: [0.28, 0.24], aftensnack: [0.12, 0.20] }
  const person = (id, kcal, protein) => ({ id, kcal: { traening: kcal, hvile: kcal - 300 }, protein, fedtMinG: 50, dagtype: () => 'traening', fordeling: () => ford })
  for (const dag of bygPlan(lavMenu14(new Date(Date.UTC(2030, 0, 7))), [person('a', 3300, 195), person('b', 2000, 130)]))
    for (const p of Object.values(dag.personer)) for (const slot of SLOTS)
      assert.deepEqual(tjekPortioner(p.maaltider[slot].items), [], `${dag.dato} ${slot} ${p.maaltider[slot].recipeId}`)
})

test('4217: fri pulje skalerer aldrig havregryn under 50 g', () => {
  const food = (name, grams) => { const f = byName.get(name); return { name, grams, kcal100: f.nutrientsPer100g.energyKcal, protein100: f.nutrientsPer100g.proteinG } }
  for (const pct of [10, 20, 30]) {
    const { meals } = skalerMaaltider([{ name: 'Morgenmad', foods: [food('Havregryn', 50), food('Mælk minimælk', 120), food('Skyr naturel', 200)] },
      { name: 'Aftensmad', foods: [food('Ris kogt', 300), food('Kyllingebryst', 180)] }], pct)
    assert.ok(meals[0].foods[0].grams >= 50, `${pct} %: ${meals[0].foods[0].grams} g`)
  }
})

test('4217: opskriften viser antal portioner', () => {
  const r = RECIPES[0]
  const html = renderToStaticMarkup(h(OpskriftPlads, { meal: { opskriftId: r.id, foods: [] } }))
  assert.match(html, /1 portion/)
})
