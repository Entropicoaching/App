import test from 'node:test'
import assert from 'node:assert/strict'
import { FOODS } from './foedevarer/index.mjs'
import { generateGramPlan } from './generator/index.mjs'
import * as regler from './maaltidsRegler.mjs'

// Ordre 4245 (Marc 15. dec. ca. 14:35: "30g havregryn og 250ml mælk, som er en meget underlig blanding da 30g havregryn
// nærmest er intet" og "250g skyr go 200g havgryn hvilket er meget svært at få end uden noget"). Restfund fra 4223,
// 4224 og 4227: hytteost 300 g, olivenolie op til 20 g og hovedmåltider under en femtedel af dagen. Gitteret er en
// mindre udgave af Hara\plan\4245\maal.mjs (2.000 til 4.000 kcal i trin på 250, 1.296 dage).
const by = new Map(FOODS.map(food => [food.id, food]))
const id = name => FOODS.find(food => food.name === name).id
const navn = item => by.get(item.foodId).name
const kcalAf = meal => meal.items.reduce((sum, item) => sum + by.get(item.foodId).nutrientsPer100g.energyKcal * item.grams / 100, 0)
const gram = (meal, name) => meal.items.find(item => navn(item) === name)?.grams ?? 0
const maal = (kcal, pp, cp) => {
  const protein = Math.round(kcal * pp / 4), carb = Math.round(kcal * cp / 4)
  return { kcal, protein, carb, fat: Math.round((kcal - protein * 4 - carb * 4) / 9) }
}
const NAVNE = ['Morgenmad', 'Frokost', 'Mellemmåltid', 'Aftensmad', 'Mellemmåltid 2', 'Mellemmåltid 3']
const plan = (targets, mc, morgenmad = []) => generateGramPlan({ targets, mealCount: mc,
  meals: NAVNE.slice(0, mc).map((name, i) => ({ id: 'm' + i, name, items: name === 'Morgenmad' ? morgenmad : [] })) })
const GROED = [{ foodId: id('Havregryn'), minGrams: 30, maxGrams: 100 }, { foodId: id('Mælk letmælk'), minGrams: 100, maxGrams: 300 }]

function fund(p, kcal, coach) {
  const ud = []
  let efterAften = false
  for (const m of p.meals) {
    const mk = kcalAf(m), snack = /^mellemmåltid/i.test(m.name)
    if (snack && efterAften && mk > 630) ud.push(`aftensnack ${m.name} ${Math.round(mk)} kcal`)
    if (m.name === 'Aftensmad') efterAften = true
    if (snack && mk > 700) ud.push(`mellemmåltid ${m.name} ${Math.round(mk)} kcal`)
    if (gram(m, 'Hytteost') > 250) ud.push(`${m.name} hytteost ${gram(m, 'Hytteost')} g`)
    for (const olie of ['Olivenolie', 'Rapsolie']) if (gram(m, olie) > 15) ud.push(`${m.name} ${olie} ${gram(m, olie)} g`)
    // Ca. 20 %: under 17 % i en plan, der rammer, er et fund (main gav ned til 10 %). Ved 2.000 kcal, 40 % protein og seks
    // måltider ligger aftensmaden på 18 % (fire skyr-mellemmåltider bærer proteinet); står i bibliotekskortet for 4245.
    // Coachens egen grød er coachens valg af varer.
    // 4417: morgenmaden sigter nu på ca. 16 % af dagen (aftenen bærer mere); dens grænse er 13 %.
    if (!snack && p.status === 'matched' && mk < (m.name === 'Morgenmad' ? 0.13 : 0.17) * kcal && !(coach && m.name === 'Morgenmad'))
      ud.push(`hovedmåltid ${m.name} ${Math.round(mk / kcal * 100)} %`)
    const maelk = gram(m, 'Mælk letmælk'), gryn = gram(m, 'Havregryn')
    if (maelk && gryn && (gryn < 50 || maelk > 3 * gryn + 5 || maelk < 2 * gryn - 5)) ud.push(`${m.name} havregryn ${gryn} g med mælk ${maelk} g`)
    const fylde = gram(m, 'Skyr naturel') / 300 + gryn / 100
    if (gram(m, 'Skyr naturel') && gryn && fylde > regler.FYLDE_MAX + 1e-9) ud.push(`${m.name} skyr ${gram(m, 'Skyr naturel')} g med havregryn ${gryn} g`)
  }
  return ud
}

test('4245: gitter 2.000 til 4.000 kcal, protein 25 til 40 %, lavt og normalt kulhydrat, ingen fund', () => {
  const alle = []
  for (const kcal of [2000, 3000, 4000]) for (const pp of [0.25, 0.4]) for (const cp of [0.1, 0.2, 0.45])
  for (const mc of [4, 6]) for (const coach of [false, true]) {
    const p = plan(maal(kcal, pp, cp), mc, coach ? GROED : [])
    for (const f of fund(p, kcal, coach)) alle.push(`${coach ? 'coach ' : ''}${kcal}/${mc}/P${pp}K${cp}: ${f}`)
  }
  assert.deepEqual(alle, [])
})

test('4245: coachens 30 g havregryn med 250 ml mælk bliver mindst 85 g havregryn', () => {
  const p = plan(maal(3000, 0.3, 0.45), 5, [{ foodId: id('Havregryn'), minGrams: 30, maxGrams: 100 },
    { foodId: id('Mælk letmælk'), minGrams: 250, maxGrams: 250 }])
  const morgen = p.meals.find(m => m.name === 'Morgenmad')
  assert.equal(gram(morgen, 'Mælk letmælk'), 250)
  assert.ok(gram(morgen, 'Havregryn') >= 85, `havregryn ${gram(morgen, 'Havregryn')} g`)
})

test('4245: coachens skyr og havregryn ved 4.000 kcal fylder højst 1,5 portion', () => {
  const p = plan(maal(4000, 0.3, 0.45), 4, [{ foodId: id('Skyr naturel'), minGrams: 150, maxGrams: 300 },
    { foodId: id('Havregryn'), minGrams: 30, maxGrams: 200 }])
  const morgen = p.meals.find(m => m.name === 'Morgenmad')
  const skyr = gram(morgen, 'Skyr naturel'), gryn = gram(morgen, 'Havregryn')
  assert.ok(gryn >= 50, `havregryn ${gryn} g`)
  assert.ok(skyr / 300 + gryn / 100 <= regler.FYLDE_MAX + 1e-9, `skyr ${skyr} g med havregryn ${gryn} g`)
})

test('4245: parGraenser og maksGramIMaaltid', () => {
  assert.equal(regler.maksGramIMaaltid('Olivenolie', 'Aftensmad'), 15)
  assert.equal(regler.maksGramIMaaltid('Hytteost', 'Aftensmad'), 250)
  assert.equal(regler.maksGramIMaaltid('Skyr naturel', 'Aftensmad'), null)
  assert.equal(regler.maksGramIMaaltid('Skyr naturel', 'Mellemmåltid'), 250)
  assert.equal(regler.maksGramIMaaltid('Tun i olie', 'Frokost'), null)
  // Marcs to eksempler: 30 g havregryn med 250 ml mælk, og skyr 250 g med havregryn 200 g.
  const [gryn, maelk] = regler.parGraenser([{ name: 'Havregryn', minGrams: 30, maxGrams: 100 }, { name: 'Mælk letmælk', minGrams: 250, maxGrams: 250 }])
  assert.deepEqual([gryn.minGrams, maelk.maxGrams], [85, 250])
  const [skyr, gryn2] = regler.parGraenser([{ name: 'Skyr naturel', minGrams: 250, maxGrams: 250 }, { name: 'Havregryn', minGrams: 50, maxGrams: 200 }])
  assert.ok(skyr.maxGrams / 300 + gryn2.maxGrams / 100 <= regler.FYLDE_MAX + 1e-9, JSON.stringify([skyr, gryn2]))
  assert.ok(gryn2.maxGrams >= 50)
  // Uden parring er alt uændret.
  assert.deepEqual(regler.parGraenser([{ name: 'Havregryn', minGrams: 30, maxGrams: 100 }]), [{ minGrams: 30, maxGrams: 100 }])
  assert.equal(regler.maelkForhold([{ name: 'Havregryn', grams: 30 }, { name: 'Mælk letmælk', grams: 250 }]).hoej, 90)
})
