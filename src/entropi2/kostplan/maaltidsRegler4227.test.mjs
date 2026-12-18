// Ordre 4227 (Marc 15. dec.: "urealtiske måltider"): coachens Generér bruger samme måltidsloft og portionsspænd som
// skillens lav-uge (én regelfil), mellemmåltider har et loft efter dagens kcal, hytteost, kvark og skyr som
// mellemmåltid højst 250 g, og hovedmåltider får ca. en femtedel af dagen. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { FOODS } from './foedevarer/index.mjs'
import { generateGramPlan } from './generator/index.mjs'
import * as lavUgeModul from '../../../scripts/kostplan/lav-uge.mjs'

// Før 4227 fandtes regelfilen ikke; så bruges lav-uges eget loft, og prøverne nedenfor viser forskellen.
const regler = await import('./maaltidsRegler.mjs').catch(() => null)
const maaltidsLoft = regler?.maaltidsLoft ?? lavUgeModul.maaltidsLoft
const byId = new Map(FOODS.map(food => [food.id, food]))
const id = name => FOODS.find(food => food.name === name).id
const erMellem = name => /^mellemmåltid/i.test(name)
const MEJERI = /^(?:Hytteost|Kvark|Skyr)/
const RAEKKEFOELGER = [['Morgenmad', 'Frokost', 'Mellemmåltid', 'Aftensmad', 'Mellemmåltid 2', 'Mellemmåltid 3'],
  ['Morgenmad', 'Frokost', 'Aftensmad', 'Mellemmåltid', 'Mellemmåltid 2', 'Mellemmåltid 3']]
// "ca. 20 %": løseren arbejder i 5 g trin og rammer dagens fire mål først. 4417 (Marc 18. dec.: "backloade en del af kcal
// til om aftenen og ikke så meget om morgenen"): morgenmaden sigter på ca. 16 % af dagen; gulvet er 13 % for den.
const HOVED_MIN = name => /morgen/i.test(name) ? 0.13 : 0.175

const maal = (kcal, pp, fp) => {
  const protein = Math.round(kcal * pp / 4), fat = Math.round(kcal * fp / 9)
  return { kcal, protein, fat, carb: Math.round((kcal - protein * 4 - fat * 9) / 4) }
}
const plan = (navne, mealCount, targets) => generateGramPlan({ targets, mealCount,
  meals: navne.slice(0, mealCount).map((name, i) => ({ id: `m${i}`, name, items: [] })) })
const kcalAf = meal => meal.items.reduce((sum, item) => sum + byId.get(item.foodId).nutrientsPer100g.energyKcal * item.grams / 100, 0)
const gramAf = meal => meal.items.reduce((sum, item) => sum + item.grams, 0)

function tjekDag(p, targets, hvor) {
  assert.notEqual(p.status, 'infeasible', hvor)
  for (const meal of p.meals) {
    const k = kcalAf(meal), sted = `${hvor}: ${meal.name} ${Math.round(k)} kcal, ${gramAf(meal)} g`
    assert.ok(gramAf(meal) <= maaltidsLoft(meal.name, targets.kcal, p.meals.length), `${sted} over måltidsloftet`)
    if (erMellem(meal.name)) {
      assert.ok(k <= Math.min(600, targets.kcal * 0.25) + 1, `${sted} over en fjerdedel af dagen`)
      for (const item of meal.items) {
        const name = byId.get(item.foodId).name
        if (MEJERI.test(name)) assert.ok(item.grams <= 250, `${sted}: ${name} ${item.grams} g`)
      }
    } else assert.ok(k >= HOVED_MIN(meal.name) * targets.kcal, `${sted} under sit gulv af dagen`)
  }
}

test('4227: lav-uge og Generér bruger samme regelfil', () => {
  assert.ok(regler, 'src/entropi2/kostplan/maaltidsRegler.mjs mangler')
  assert.equal(lavUgeModul.maaltidsLoft, regler.maaltidsLoft)
  assert.equal(lavUgeModul.maaltidsType, regler.maaltidsType)
  assert.equal(regler.snackMaxGram('Hytteost'), 250)
  assert.equal(regler.snackMaxGram('Kvark naturel'), 250)
  assert.equal(regler.snackMaxGram('Skyr naturel'), 250)
  assert.equal(regler.snackMaxGram('Banan'), null)
  assert.equal(regler.maaltidsType('Måltid 2'), null)
})

test('4227: Generér fra 1.400 til 4.000 kcal på 4 til 6 måltider holder loft, snackloft og hovedmåltidets andel', () => {
  for (const navne of RAEKKEFOELGER) for (let mealCount = 4; mealCount <= 6; mealCount++) {
    for (let kcal = 1400; kcal <= 4000; kcal += 200) for (const pp of [0.25, 0.30, 0.35]) for (const fp of [0.20, 0.25, 0.30, 0.35]) {
      const targets = maal(kcal, pp, fp)
      tjekDag(plan(navne, mealCount, targets), targets, `${mealCount} måltider, ${kcal} kcal, P${pp} F${fp}`)
    }
  }
})

// 4224: "ved meget lavt kulhydrat kan et hovedmaaltid blive ca. 130 kcal".
test('4227: meget lavt kulhydrat ved lave mål giver ingen hovedmåltider på ca. 130 kcal', () => {
  for (const navne of RAEKKEFOELGER) for (let mealCount = 4; mealCount <= 6; mealCount++) {
    for (let kcal = 1400; kcal <= 2000; kcal += 200) for (const [pp, fp] of [[0.40, 0.35], [0.35, 0.35], [0.40, 0.30]]) {
      const targets = maal(kcal, pp, fp)
      tjekDag(plan(navne, mealCount, targets), targets, `${mealCount} måltider, ${kcal} kcal, P${pp} F${fp}`)
    }
  }
})

// 4223: "hytteost kan stadig blive 300 g som aftensnack"; 4224: "et mellemmaaltid ved 4.000 kcal kan blive ca. 900 kcal".
test('4227: coachens eget mellemmåltid med hytteost holdes på 250 g og en fjerdedel af dagen', () => {
  const targets = maal(4000, 0.25, 0.30)
  const p = generateGramPlan({ targets, mealCount: 4, meals: [
    { id: 'm', name: 'Morgenmad', items: [] }, { id: 'f', name: 'Frokost', items: [] }, { id: 'a', name: 'Aftensmad', items: [] },
    { id: 's', name: 'Aftensnack', items: [{ foodId: id('Hytteost'), minGrams: 50, maxGrams: 400 },
      { foodId: id('Mandler'), minGrams: 10, maxGrams: 100 }, { foodId: id('Rugbrød'), minGrams: 30, maxGrams: 200 }] }] })
  const snack = p.meals.find(meal => meal.name === 'Aftensnack')
  assert.ok(snack.items.find(item => item.foodId === id('Hytteost')).grams <= 250)
  assert.ok(kcalAf(snack) <= 600 + 1, `${Math.round(kcalAf(snack))} kcal`)
})

test('4227: lav-uge giver hytteost og kvark som aftensnack højst 250 g', () => {
  const dag = [{ name: 'Morgenmad', items: ['Havregryn', 'Mælk minimælk', 'Æble', 'Valnødder'] },
    { name: 'Frokost', items: ['Rugbrød', 'Kyllingebryst', 'Æg helt', 'Agurk'] },
    { name: 'Aftensmad', items: ['Laks fersk', 'Kartofler kogte', 'Broccoli', 'Olivenolie'] },
    { name: 'Aftensnack', items: ['Hytteost', 'Knækbrød'] }]
  const kvark = dag.map(m => m.name === 'Aftensnack' ? { ...m, items: ['Kvark naturel', 'Müsli uden sukker'] } : m)
  const { ugeplan } = lavUgeModul.lavUge({ athleteId: '33333333-3333-4333-8333-333333333333', goal: 'vedligehold', intensity: 0.5,
    rationale: 'Syntetisk kostklient.', basisAsOf: '2026-12-15', targets: { kcal: 3000, protein: 190, as_of: '2026-12-15' },
    fat: 100, carb: 335, start: '2026-12-15', dagtyper: [dag, kvark] })
  for (const day of ugeplan.days) {
    const snack = day.meals.find(meal => meal.name === 'Aftensnack')
    for (const p of snack.portions) if (/^(?:local:Hytteost|local:Kvark)/.test(p.foodId)) assert.ok(p.grams <= 250, `${day.date} ${p.foodId} ${p.grams} g`)
  }
})
