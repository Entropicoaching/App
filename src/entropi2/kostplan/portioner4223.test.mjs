// Ordre 4223 (Marc 15. dec.: "oplever stadig der er urealtiske måltider fx 30g havregryn og 250ml mælk ... 250g skyr go
// 200g havgryn"): de tre veje, KONTROL for 4217 fandt. Mælketyper og plantedrikke, coachens egne varer og Ret gram,
// og Generér ved høje mål. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { renderToStaticMarkup } from 'react-dom/server'
import { FOODS } from './foedevarer/index.mjs'
import { DANSKE_DAGLIGVARER } from './realisme.mjs'
import { tjekPortioner, retForhold, portionSpaend, usaedvanligPortion } from './portioner.mjs'
import { generateGramPlan } from './generator/index.mjs'
import { MAALTID_LOFT_KCAL } from './generator/hoejeMaal.mjs'
import { generateCoachGrams } from './coach/gramPlan.mjs'
import { catalogFoods } from './coach/model.mjs'
import { retDagView } from './coach/ClaudeWeek.mjs'

const byName = new Map(FOODS.map(food => [food.name, food]))
const byId = new Map(FOODS.map(food => [food.id, food]))
const vare = (name, grams) => ({ foodId: byName.get(name).id, grams })
const MAELK = ['Mælk minimælk', 'Mælk letmælk', 'Mælk sødmælk', 'Havremælk', 'Sojamælk']

test('4223: forholdet 2 til 3 gange havregrynene gælder alle mælketyper og plantedrikke', () => {
  for (const name of MAELK) {
    assert.ok(tjekPortioner([vare('Havregryn', 60), vare(name, 250)]).some(p => p.startsWith(`${name} 250 g passer ikke`)), name)
    assert.deepEqual(tjekPortioner([vare('Havregryn', 60), vare(name, 150)]), [], name)
    const rettet = retForhold([vare('Havregryn', 60), { ...vare(name, 250) }])
    assert.ok(rettet[1].grams >= 120 && rettet[1].grams <= 180, `${name} ${rettet[1].grams}`)
    assert.ok(portionSpaend(name), name)
  }
  for (const name of ['Mælk letmælk', 'Mælk sødmælk']) assert.ok(DANSKE_DAGLIGVARER[name], `${name} på realismelisten`)
})

test('4223: coachens egne varer bruger portionsspændet som grænse i Generér', () => {
  const catalog = catalogFoods(FOODS)
  const selection = [{ id: 'm', name: 'Morgenmad', items: [
    { foodId: byName.get('Havregryn').id, minGrams: 150, maxGrams: 200 },
    { foodId: byName.get('Skyr naturel').id, minGrams: 50, maxGrams: 500 }] }]
  const { meals } = generateCoachGrams(selection, { kcal: 900, protein: 50, carb: 120, fat: 10 }, catalog)
  for (const item of meals[0].items) {
    const s = portionSpaend(item.food.name)
    assert.ok(item.grams >= s.min && item.grams <= s.max, `${item.food.name} ${item.grams} g`)
  }
})

test('4223: Ret gram må sætte andre gram, men viser en rolig advarsel uden for spændet', () => {
  assert.equal(usaedvanligPortion('Havregryn', 200), 'Usædvanlig portion: normalt 50 til 100 g')
  assert.equal(usaedvanligPortion('Havregryn', '30'), 'Usædvanlig portion: normalt 50 til 100 g')
  assert.equal(usaedvanligPortion('Havregryn', 80), null)
  assert.equal(usaedvanligPortion('Havregryn', ''), null)
  assert.equal(usaedvanligPortion('Ukendt vare', 900), null)
  const food = byName.get('Havregryn')
  const ret = { raekker: [{ name: 'Morgenmad', portions: [{ foodId: food.id, name: 'Havregryn', grams: '200', food }] }] }
  const html = renderToStaticMarkup(retDagView({ date: '2030-01-07', label: 'mandag' }, ret))
  assert.match(html, /value="200"/)
  // 4261: over vareloftet siger linjen loftet i stedet (onRetGram retter tallet til loftet); under spændet som før.
  assert.match(html, /Højst 100 g havregryn/)
  ret.raekker[0].portions[0].grams = '30'
  assert.match(renderToStaticMarkup(retDagView({ date: '2030-01-07', label: 'mandag' }, ret)), /Usædvanlig portion: normalt 50 til 100 g/)
  ret.raekker[0].portions[0].grams = '80'
  assert.doesNotMatch(renderToStaticMarkup(retDagView({ date: '2030-01-07', label: 'mandag' }, ret)), /Usædvanlig/)
})

test('4223: Generér fra 1.500 til 4.000 kcal pr. dag: intet måltid over sit loft og ingen status infeasible', () => {
  const navne = ['Morgenmad', 'Frokost', 'Mellemmåltid', 'Aftensmad', 'Mellemmåltid 2']
  // Fem måltider under 2.000 kcal er et lavt mål (mindsteportionerne alene giver for meget protein), ikke denne vej.
  for (const mealCount of [1, 2, 3, 4, 5]) for (let kcal = mealCount === 5 ? 2000 : 1500; kcal <= 4000; kcal += 250) {
    const protein = Math.round(kcal * 0.25 / 4), fat = Math.round(kcal * 0.27 / 9)
    const targets = { kcal, protein, fat, carb: Math.round((kcal - protein * 4 - fat * 9) / 4) }
    const plan = generateGramPlan({ targets, mealCount, meals: navne.slice(0, mealCount).map((name, i) => ({ id: `m${i}`, name, items: [] })) })
    const hvor = `${mealCount} måltider, ${kcal} kcal`
    assert.notEqual(plan.status, 'infeasible', hvor)
    for (const meal of plan.meals) {
      const g = Object.fromEntries(meal.items.map(item => [byId.get(item.foodId).name, item.grams]))
      const mealKcal = meal.items.reduce((sum, item) => sum + byId.get(item.foodId).nutrientsPer100g.energyKcal * item.grams / 100, 0)
      assert.ok(mealKcal <= MAALTID_LOFT_KCAL + 1, `${hvor}: ${meal.name} ${Math.round(mealKcal)} kcal`)
      assert.ok(!(g['Skyr naturel'] >= 300 && g.Havregryn >= 100), `${hvor}: ${meal.name} skyr 300 g og havregryn 100 g`)
      assert.deepEqual(tjekPortioner(meal.items), [], `${hvor}: ${meal.name}`)
    }
  }
})
