// Ordre 4224 (Marc 15. dec.: "oplever stadig der er urealtiske måltider"): de to rester fra 4223. Lave mål (1.200 til
// 2.000 kcal på mange måltider) gav status infeasible, og et mellemmåltid ved 4.000 kcal kunne blive ca. 900 kcal.
// Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { FOODS } from './foedevarer/index.mjs'
import { tjekPortioner, portionSpaend } from './portioner.mjs'
import { generateGramPlan } from './generator/index.mjs'
import { MAALTID_LOFT_KCAL, mellemmaaltidLoft } from './generator/hoejeMaal.mjs'

const byId = new Map(FOODS.map(food => [food.id, food]))
const erMellem = name => /^mellemmåltid(?:\s+\d+)?$/i.test(name)
const RAEKKEFOELGER = [['Morgenmad', 'Frokost', 'Mellemmåltid', 'Aftensmad', 'Mellemmåltid 2', 'Mellemmåltid 3'],
  ['Morgenmad', 'Frokost', 'Aftensmad', 'Mellemmåltid', 'Mellemmåltid 2', 'Mellemmåltid 3']]

const plan = (navne, mealCount, kcal) => {
  const protein = Math.round(kcal * 0.25 / 4), fat = Math.round(kcal * 0.27 / 9)
  const targets = { kcal, protein, fat, carb: Math.round((kcal - protein * 4 - fat * 9) / 4) }
  return generateGramPlan({ targets, mealCount, meals: navne.slice(0, mealCount).map((name, i) => ({ id: `m${i}`, name, items: [] })) })
}
const mealKcal = meal => meal.items.reduce((sum, item) => sum + byId.get(item.foodId).nutrientsPer100g.energyKcal * item.grams / 100, 0)

test('4224: mellemmåltidets loft er en fjerdedel af dagen og højst 600 kcal', () => {
  assert.equal(mellemmaaltidLoft(1200), 300)
  assert.equal(mellemmaaltidLoft(2000), 500)
  assert.equal(mellemmaaltidLoft(4000), 600)
})

test('4224: Generér fra 1.200 til 4.000 kcal på 3 til 6 måltider: ingen infeasible, mellemmåltider under loftet', () => {
  for (const navne of RAEKKEFOELGER) for (let mealCount = 3; mealCount <= 6; mealCount++) {
    for (let kcal = 1200; kcal <= 4000; kcal += 200) {
      const p = plan(navne, mealCount, kcal), hvor = `${navne.slice(0, mealCount).join('/')}, ${kcal} kcal`
      assert.notEqual(p.status, 'infeasible', hvor)
      assert.equal(p.status, 'matched', hvor)
      assert.ok(p.meals.length >= mealCount, hvor)
      for (const meal of p.meals) {
        const k = mealKcal(meal)
        assert.ok(k <= MAALTID_LOFT_KCAL + 1, `${hvor}: ${meal.name} ${Math.round(k)} kcal`)
        if (erMellem(meal.name)) assert.ok(k <= mellemmaaltidLoft(kcal) + 1, `${hvor}: ${meal.name} ${Math.round(k)} kcal`)
        assert.ok(meal.items.length > 0, `${hvor}: ${meal.name} er tomt`)
        for (const item of meal.items) {
          const name = byId.get(item.foodId).name, s = portionSpaend(name)
          assert.ok(!s || item.grams >= s.min, `${hvor}: ${meal.name} ${name} ${item.grams} g under ${s?.min} g`)
        }
        assert.deepEqual(tjekPortioner(meal.items), [], `${hvor}: ${meal.name}`)
      }
      // Ekstra måltider får et navn, der ikke findes i forvejen.
      assert.equal(new Set(p.meals.map(meal => meal.name)).size, p.meals.length, hvor)
    }
  }
})

test('4224: en dag uden aftensmad får en aftensmad, før den får flere mellemmåltider', () => {
  const p = plan(RAEKKEFOELGER[0], 3, 4000)
  assert.ok(p.meals.some(meal => meal.name === 'Aftensmad'), p.meals.map(meal => meal.name).join(', '))
  assert.ok(p.meals.length <= 6, p.meals.map(meal => meal.name).join(', '))
})

test('4224: 1.400 kcal på fem måltider rammer målet med frugt som mellemmåltid', () => {
  const p = plan(RAEKKEFOELGER[0], 5, 1400)
  assert.equal(p.status, 'matched')
  const mellem = p.meals.filter(meal => erMellem(meal.name)).flatMap(meal => meal.items.map(item => byId.get(item.foodId).name))
  assert.ok(mellem.some(name => name === 'Æble' || name === 'Banan'), mellem.join(', '))
})
