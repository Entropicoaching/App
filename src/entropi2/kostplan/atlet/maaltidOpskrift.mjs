import * as opskrifter from '../husstand/opskrifter.mjs'
import { heleKcal } from '../kcalVisning.mjs'

// 3959 (fund 10): ingredienserne vises ét sted, i Se opskrift (MealRecipe). Samme opskriftsopslag som MealRecipe;
// ukendt eller manglende opskrift_id giver false, så måltidet fortsat viser sine gram.
const ALLE = opskrifter.ALLE_OPSKRIFTER ?? opskrifter.HUSSTAND_OPSKRIFTER
const tal = value => new Intl.NumberFormat('da-DK', { maximumFractionDigits: 1 }).format(value)

export const harOpskrift = meal => !!(meal?.opskriftId && ALLE.find(item => item.id === meal.opskriftId))

// Kort linje for et måltid med opskrift: kcal og protein (navnet står i knappen).
export function kcalProteinLinje(meal) {
  const v = meal?.values
  if (!v || !Number.isFinite(Number(v.kcal)) || !Number.isFinite(Number(v.protein))) return null
  return `${heleKcal(v.kcal)} kcal · ${tal(v.protein)} g protein`
}
