// 4450: meal_logs har ingen kolonne til "skønnet", så en række kendes på, at kulhydrat og fedt er det skøn, 4442 sætter ved
// "spist ude" (resten efter protein, 55 % kulhydrat og 45 % fedt). Samme formel bruges til at skrive og til at genkende rækken.
import { parseInputNumber } from '../../athlete/kostNumbers.mjs'

export const SKOEN_KULHYDRAT = 0.55
export const SKOEN_FEDT = 0.45

export function skoenCarbFat(kcal, protein) {
  const rest = Math.max(0, kcal - protein * 4)
  return { carb: rest * SKOEN_KULHYDRAT / 4, fat: rest * SKOEN_FEDT / 9 }
}

// ±1 g, fordi kcal og protein er rundet til hele tal, før rækken gemmes.
export function erAnslaaet(row) {
  const [kcal, protein, carb, fat] = ['kcal', 'protein', 'carb', 'fat'].map(key => parseInputNumber(row?.[key]))
  if ([kcal, protein, carb, fat].some(v => v === null) || !(kcal > 0)) return false
  const skoen = skoenCarbFat(kcal, protein)
  return Math.abs(carb - skoen.carb) <= 1 && Math.abs(fat - skoen.fat) <= 1
}

export const dagHarAnslaaet = (rows, date) => (Array.isArray(rows) ? rows : []).some(row => row?.date === date && erAnslaaet(row))
