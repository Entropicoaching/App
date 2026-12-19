// Ordre 4423: coachens Generér med valg. Samme gramplan som Generér (generateCoachGrams, 4417's fordeling), og for hvert
// måltid 2 til 3 alternative retter (valg4423.mjs), der hver rammer måltidets kcal og protein inden for 5 %.
// "Vil ikke have"-varer tages ud af coachens valg og kataloget før Generér; ønskeretter står først.
// Ligger i sin egen fil, så Generér-knappens bundle er uændret, til visningen kobles på.
import { generateCoachGrams } from './gramPlan.mjs'
import { lavAlternativer, holdDagen, tjekOensker, sumMakro, MAKS_ALTERNATIVER, RESERVE, GRUND_GENERER, GRUND_VIL_IKKE, GRUND_RAMMER } from '../valg4423.mjs'
import { DANSKE_DAGLIGVARER } from '../realisme.mjs'

const fem = (g, op) => op(g / 5) * 5

// aften (4447): 4431's aftenpræference går videre til Generér, så editorens måltider er de samme som uden valg.
export function generateCoachValg(selection, targets, catalog, { holdAntal = false, aften = false, antal = MAKS_ALTERNATIVER, oensker = {}, goal, intensity } = {}) {
  const o = tjekOensker(oensker)
  const ikke = new Set(o.vilIkke)
  const katalog = catalog.filter(food => !ikke.has(food.name))
  const valgt = selection.map(meal => ({ ...meal, items: meal.items.filter(item => katalog.some(food => food.id === item.foodId)) }))
  // Kan Generér ikke foreslå uden varerne (fx morgenmadens profil er kun skyr), laves dagen med hele kataloget;
  // retter med varerne springes så over i alternativerne, så første alternativ aldrig har dem.
  let plan
  try { plan = generateCoachGrams(valgt, targets, katalog, { holdAntal, aften }) } catch { plan = generateCoachGrams(valgt, targets, catalog, { holdAntal, aften }) }
  const sum = key => plan.meals.reduce((s, meal) => s + meal.items.reduce((t, item) => t + item.food.per100g[key] * item.grams / 100, 0), 0)
  const skala = { kcal: targets.kcal / sum('kcal'), protein: targets.protein / sum('protein') }
  // KONTROL 4423: Generér må aldrig stoppe af valget. Kan et måltid ikke få en ret (fx Generérs eget måltid med
  // proteinpulver, der ikke er en dansk dagligvare), beholder det Generérs måltid alene (faerre: true), som i dag.
  const alternativer = holdDagen(plan.meals.map(meal => {
    const items = meal.items.map(item => ({ food: item.food, grams: item.grams }))
    try { return lavAlternativer({ name: meal.name, items }, { antal, reserve: RESERVE, oensker: o, skala, goal, intensity }) } catch {
      const grund = items.some(item => !DANSKE_DAGLIGVARER[item.food.name]) ? GRUND_GENERER : o.vilIkke.length ? GRUND_VIL_IKKE : GRUND_RAMMER
      return [{ name: meal.name, kilde: 'dagens', faerre: true, grund, totals: sumMakro(items),
        items: meal.items.map(item => ({ name: item.food.name, foodId: item.food.id, grams: item.grams })) }]
    }
  }), targets, antal)
  const iEditor = alt => ({ name: alt.name, kilde: alt.kilde, totals: alt.totals, ...(alt.faerre ? { faerre: true, grund: alt.grund } : {}),
    items: alt.items.map(item => {
      const food = catalog.find(f => f.id === item.foodId)
      if (!food) throw TypeError('Fødevaren findes ikke i coachens katalog.')
      const v = DANSKE_DAGLIGVARER[item.name] ?? { minGram: item.grams, maxGram: item.grams }
      return { food: structuredClone(food), grams: item.grams, minGrams: fem(v.minGram, Math.ceil), maxGrams: fem(v.maxGram, Math.floor) }
    }) })
  const ud = alternativer.map(alts => alts.map(iEditor))
  // Ingen valg betyder første alternativ: editorens måltider er første alternativ.
  // maal (ordre 4429): Generérs måltid i kcal og protein, som hvert alternativ er målt mod (5 %).
  const maal = plan.meals.map(meal => { const t = sumMakro(meal.items.map(item => ({ food: item.food, grams: item.grams }))); return { kcal: t.kcal, protein: t.protein } })
  return { result: plan.result, meals: ud.map((alts, j) => ({ id: plan.meals[j].id, name: plan.meals[j].name, items: alts[0].items })), alternativer: ud, maal }
}
