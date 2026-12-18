// Ordre 4423: coachens Generér med valg. Samme gramplan som Generér (generateCoachGrams, 4417's fordeling), og for hvert
// måltid 2 til 3 alternative retter (valg4423.mjs), der hver rammer måltidets kcal og protein inden for 5 %.
// "Vil ikke have"-varer tages ud af coachens valg og kataloget før Generér; ønskeretter står først.
// Ligger i sin egen fil, så Generér-knappens bundle er uændret, til visningen kobles på.
import { generateCoachGrams } from './gramPlan.mjs'
import { lavAlternativer, holdDagen, tjekOensker, MAKS_ALTERNATIVER } from '../valg4423.mjs'
import { DANSKE_DAGLIGVARER } from '../realisme.mjs'

const fem = (g, op) => op(g / 5) * 5

export function generateCoachValg(selection, targets, catalog, { holdAntal = false, antal = MAKS_ALTERNATIVER, oensker = {}, goal, intensity } = {}) {
  const o = tjekOensker(oensker)
  const ikke = new Set(o.vilIkke)
  const katalog = catalog.filter(food => !ikke.has(food.name))
  const valgt = selection.map(meal => ({ ...meal, items: meal.items.filter(item => katalog.some(food => food.id === item.foodId)) }))
  // Kan Generér ikke foreslå uden varerne (fx morgenmadens profil er kun skyr), laves dagen med hele kataloget;
  // retter med varerne springes så over i alternativerne, så første alternativ aldrig har dem.
  let plan
  try { plan = generateCoachGrams(valgt, targets, katalog, { holdAntal }) } catch { plan = generateCoachGrams(valgt, targets, catalog, { holdAntal }) }
  const sum = key => plan.meals.reduce((s, meal) => s + meal.items.reduce((t, item) => t + item.food.per100g[key] * item.grams / 100, 0), 0)
  const skala = { kcal: targets.kcal / sum('kcal'), protein: targets.protein / sum('protein') }
  const alternativer = holdDagen(plan.meals.map(meal => lavAlternativer({ name: meal.name, items: meal.items.map(item => ({ food: item.food, grams: item.grams })) },
    { antal, reserve: 3, oensker: o, skala, goal, intensity })), targets, antal)
  const iEditor = alt => ({ name: alt.name, kilde: alt.kilde, totals: alt.totals,
    items: alt.items.map(item => {
      const food = catalog.find(f => f.id === item.foodId)
      if (!food) throw TypeError('Fødevaren findes ikke i coachens katalog.')
      const v = DANSKE_DAGLIGVARER[item.name]
      return { food: structuredClone(food), grams: item.grams, minGrams: fem(v.minGram, Math.ceil), maxGrams: fem(v.maxGram, Math.floor) }
    }) })
  const ud = alternativer.map(alts => alts.map(iEditor))
  // Ingen valg betyder første alternativ: editorens måltider er første alternativ.
  return { result: plan.result, meals: ud.map((alts, j) => ({ id: plan.meals[j].id, name: plan.meals[j].name, items: alts[0].items })), alternativer: ud }
}
