import test from 'node:test'
import assert from 'node:assert/strict'
import { FOODS } from './foedevarer/index.mjs'
import { vareLofter, holdUnderLoft, loftTekst } from './portioner.mjs'
import { maaltidsLoft, mellemmaaltidLoft, erSnack, erHovedmaaltid, snackMaxGram } from './maaltidsRegler.mjs'
import { generateCoachGrams, iSpaend } from './coach/gramPlan.mjs'
import { catalogFoods } from './coach/model.mjs'
import { retDagPlan } from './coach/retDag.mjs'

// Ordre 4261 (Marc 15. dec.: "urealtiske måltider fx 30g havregryn og 250ml mælk ... 250g skyr go 200g havgryn"):
// Ret gram, coachens min/max og coachens Generér holder hver vare under samme loft som generatoren.
const foods = catalogFoods(FOODS)
const id = name => FOODS.find(food => food.name === name).id
const kcal = 3250
const targets = { kcal, protein: Math.round(kcal * 0.4 / 4), fat: Math.round(kcal * 0.25 / 9), carb: Math.round(kcal * 0.35 / 4) }

test('vareloftet er generatorens: normalt spænd, hovedretsspænd, olie og mejeri', () => {
  assert.deepEqual(vareLofter('Morgenmad', ['Havregryn', 'Skyr naturel', 'Mælk letmælk']), [100, 300, 300])
  assert.deepEqual(vareLofter('Aftensmad', ['Hakket oksekød 8%', 'Ris kogt', 'Olivenolie']), [250, 400, 15])
  assert.equal(vareLofter('Mellemmåltid', ['Hytteost'])[0], 250)
  assert.equal(vareLofter('Mellemmåltid', ['Skyr naturel'])[0], 250)
})

test('et tal over loftet bliver loftet, og teksten siger hvorfor', () => {
  assert.equal(holdUnderLoft('400', 100), '100')
  assert.equal(holdUnderLoft(400, 100), 100)
  assert.equal(holdUnderLoft('80', 100), '80')
  assert.equal(holdUnderLoft('', 100), '')
  assert.match(loftTekst('Havregryn', '100', 100), /^Højst 100 g havregryn/)
  assert.equal(loftTekst('Havregryn', '80', 100), null)
})

test('Ret gram gemmer aldrig over loftet', () => {
  const food = foods.find(f => f.name === 'Havregryn')
  const plan = retDagPlan({ athleteId: 'a', dag: { date: '2026-12-16' },
    raekker: [{ name: 'Morgenmad', portions: [{ foodId: food.id, name: 'Havregryn', grams: '400', food }] }] })
  assert.equal(plan.meals[0].items[0].grams, 100)
})

test('coachens min/max går ikke over vareloftet i Generér', () => {
  assert.deepEqual(iSpaend('Hakket oksekød 8%', 100, 600, 250), { minGrams: 100, maxGrams: 250 })
  assert.deepEqual(iSpaend('Havregryn', 30, 400, 100), { minGrams: 50, maxGrams: 100 })
})

function tjek(sel) {
  const r = generateCoachGrams(sel, targets, foods)
  const antalHoved = sel.filter(m => erHovedmaaltid(m.name)).length, antalSnacks = sel.filter(m => erSnack(m.name)).length
  for (const meal of r.meals) {
    const lofter = vareLofter(meal.name, meal.items.map(i => i.food.name))
    meal.items.forEach((item, i) => {
      if (lofter[i]) assert.ok(item.grams <= lofter[i], `${meal.name}: ${item.food.name} ${item.grams} g over ${lofter[i]} g`)
      if (erSnack(meal.name) && snackMaxGram(item.food.name)) assert.ok(item.grams <= snackMaxGram(item.food.name))
    })
    const gram = meal.items.reduce((s, i) => s + i.grams, 0)
    assert.ok(gram <= maaltidsLoft(meal.name, kcal, r.meals.length) + 1e-9, `${meal.name} ${gram} g over måltidsloftet`)
    if (erSnack(meal.name)) {
      const k = meal.items.reduce((s, i) => s + i.food.per100g.kcal * i.grams / 100, 0)
      assert.ok(k <= mellemmaaltidLoft(kcal, antalHoved, antalSnacks) + 1, `${meal.name} ${Math.round(k)} kcal over snackloftet`)
    }
  }
  return r
}
const valg = (name, items, i) => ({ id: 'meal-' + i, name, items: items.map(([n, a, b]) => ({ foodId: id(n), minGrams: a, maxGrams: b })) })

test('3.250 kcal og 40 % protein: tomme måltider giver ingen vare over loftet og ingen snack over sit loft', () => {
  tjek(['Morgenmad', 'Frokost', 'Aftensmad'].map((name, i) => valg(name, [], i)))
})

test('3.250 kcal og 40 % protein: coachens brede min/max giver ingen vare over loftet', () => {
  tjek([['Morgenmad', [['Havregryn', 30, 400], ['Skyr naturel', 100, 600]]],
    ['Frokost', [['Kyllingebryst', 100, 600], ['Ris kogt', 100, 800]]],
    ['Aftensmad', [['Hytteost', 100, 600], ['Hakket oksekød 8%', 100, 600]]]].map(([n, items], i) => valg(n, items, i)))
})

test('3.250 kcal og 40 % protein: hytteost som aftensnack bliver ikke 300 g', () => {
  const r = tjek([['Morgenmad', []], ['Frokost', []], ['Aftensmad', []], ['Aftensnack', [['Hytteost', 250, 600]]]]
    .map(([n, items], i) => valg(n, items, i)))
  const snack = r.meals.find(m => m.name === 'Aftensnack')
  assert.ok(snack.items.every(i => i.food.name !== 'Hytteost' || i.grams <= 250))
})
