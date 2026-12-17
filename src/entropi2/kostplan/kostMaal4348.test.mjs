import test from 'node:test'
import assert from 'node:assert/strict'
import { generateCoachGrams } from './coach/gramPlan.mjs'
import { catalogFoods } from './coach/model.mjs'
import { FOODS } from './foedevarer/index.mjs'
import { maaltidsLoft } from './maaltidsRegler.mjs'

// Ordre 4348 (4341 KONTROL: 92 af 1.560 genererede planer uden for 7 % kcal og 10 % protein, 76 med 3 måltider og
// valgt antal; 3.600 kcal med 3 måltider viste "Målet kan ikke nås"). Generér med valgt antal lod fedtet styre: på den
// tætte vej fik hvert måltid mandler og olie, og løseren holdt kcal og protein nede for at ramme fedtets lille tolerance.
// Syntetiske mål (45 % kulhydrat, resten fedt), ingen rigtige data. Kriteriet er det samme som kostPortioner4341: kcal
// inden for 7 % og protein inden for 10 %, eller 3 fulde måltider med kcal højst 10 % under, protein inden for 10 % og
// afvigelsen vist.
const foods = catalogFoods(FOODS)
const id = name => 'local:' + encodeURIComponent(name)
const NAVNE = { 3: ['Morgenmad', 'Frokost', 'Aftensmad'], 4: ['Morgenmad', 'Frokost', 'Mellemmåltid', 'Aftensmad'] }
const maal = (kcal, pp) => {
  const protein = Math.round(kcal * pp / 4), carb = Math.round(kcal * 0.45 / 4)
  return { kcal, protein, carb, fat: Math.round((kcal - protein * 4 - carb * 4) / 9) }
}
function dag(kcal, pp, mc, valg = null, plads = 0) {
  const t = maal(kcal, pp)
  const sel = NAVNE[mc].map((name, i) => ({ id: `m${i}`, name,
    items: valg && i === plads ? valg.map(n => ({ foodId: id(n), minGrams: 5, maxGrams: 1000 })) : [] }))
  const plan = generateCoachGrams(sel, t, foods, { holdAntal: true })
  const all = plan.meals.flatMap(m => m.items), sum = key => all.reduce((s, it) => s + it.food.per100g[key] * it.grams / 100, 0)
  const dk = (sum('kcal') - t.kcal) / t.kcal * 100, dp = (sum('protein') - t.protein) / t.protein * 100, df = (sum('fat') - t.fat) / t.fat * 100
  const fuld = mc === 3 && plan.meals.every(m => m.items.length >= 6 || m.items.reduce((s, it) => s + it.grams, 0) >= 0.85 * maaltidsLoft(m.name, kcal, mc))
  const inde = Math.abs(dk) <= 7 && Math.abs(dp) <= 10 || fuld && dk >= -10 && Math.abs(dp) <= 10 && /afvigelserne/.test(plan.result.message)
  return { plan, dk, dp, df, inde, label: `${kcal} kcal, ${pp * 100} % protein, ${mc} måltider: kcal ${dk.toFixed(1)} %, protein ${dp.toFixed(1)} %` }
}

test('4348: 3.600 kcal med 3 måltider og valgt antal ligger inden for kriteriet (før -10,9 % kcal)', () => {
  const d = dag(3600, 0.30, 3)
  assert.equal(d.plan.meals.length, 3)
  assert.ok(d.inde, d.label)
  assert.ok(d.df <= 25, `fedt ${d.df.toFixed(1)} % over`)
})

test('4348: 1.800 kcal og 35 % protein med 3 måltider rammer kcal og protein (før -11,9 % protein)', () => {
  const d = dag(1800, 0.35, 3)
  assert.ok(Math.abs(d.dk) <= 7 && Math.abs(d.dp) <= 10, d.label)
  assert.ok(d.df <= 25, `fedt ${d.df.toFixed(1)} % over`)
})

test('4348: høje mål med coachens skyr og havregryn og 3 eller 4 måltider ligger inden for kriteriet', () => {
  for (const [kcal, pp, mc, plads] of [[3800, 0.25, 3, 1], [3300, 0.30, 3, 1], [2800, 0.35, 3, 1], [3800, 0.35, 4, 0]]) {
    const d = dag(kcal, pp, mc, ['Skyr naturel', 'Havregryn'], plads)
    assert.equal(d.plan.meals.length, mc)
    assert.ok(d.inde, d.label)
    assert.ok(d.df <= 25, `${d.label}, fedt ${d.df.toFixed(1)} % over`)
  }
})
