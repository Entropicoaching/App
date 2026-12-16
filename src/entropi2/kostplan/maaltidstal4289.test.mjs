import test from 'node:test'
import assert from 'node:assert/strict'
import { generateGramPlan } from './generator/index.mjs'

// Ordre 4289 (4282 KONTROL: ved 3.800 kcal og 5 maaltider gav Generer 7, det sidste kun 60 g aeg og 100 g banan).
// Generer holder det valgte antal maaltider, og intet maaltid er under en femtedel af gennemsnittet.
const PROFILER = [[1800, 0.30, 0.40], [2300, 0.30, 0.45], [2800, 0.25, 0.50], [3300, 0.25, 0.45], [3800, 0.22, 0.50]]
const maal = ([kcal, pp, cp]) => {
  const protein = Math.round(kcal * pp / 4), carb = Math.round(kcal * cp / 4)
  return { kcal, protein, carb, fat: Math.round((kcal - protein * 4 - carb * 4) / 9) }
}
const NAVNE = ['Morgenmad', 'Frokost', 'Mellemmåltid', 'Aftensmad', 'Mellemmåltid 2', 'Mellemmåltid 3']

export function maaltidstal(pr, mc) {
  const p = generateGramPlan({ targets: maal(pr), mealCount: mc,
    meals: NAVNE.slice(0, mc).map((name, i) => ({ id: 'm' + i, name, items: [] })) })
  const kcal = p.meals.map(m => m.items.reduce((s, it) => s + it.food.kcal100 * it.grams / 100, 0))
  return { p, antal: p.meals.length, kcal }
}

test('4289: Generer holder det valgte antal maaltider og intet maaltid under en femtedel af gennemsnittet', () => {
  const fund = []
  for (const pr of PROFILER) for (const mc of [4, 5, 6]) {
    const { p, antal, kcal } = maaltidstal(pr, mc)
    const snit = kcal.reduce((a, b) => a + b, 0) / kcal.length
    if (antal !== mc) fund.push(`${pr[0]}/${mc}: ${antal} maaltider`)
    kcal.forEach((k, i) => { if (k < snit / 5) fund.push(`${pr[0]}/${mc}: ${p.meals[i].name} ${Math.round(k)} kcal under en femtedel af ${Math.round(snit)}`) })
  }
  assert.deepEqual(fund, [])
})
