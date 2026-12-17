import { nutritionBasis, nutritionWeek } from '../kostMaal/nutritionWeek.mjs'
import { kostMaalModel } from '../kostMaal/model.mjs'
import { kcalTekst, gramTekst } from '../kostplan/kcalVisning.mjs'

// Ordre 4297: atletkortets kostlinje under vægtlinjen, fx "Kost: 5 af 7 dage logget, snit 2.350 kcal".
// Ingen ny læsning: forsidens ene kostlæsning (meal_logs for alle coachens atleter, de seneste 7 dage,
// coachNutritionRead). "Spist som planlagt" og egne måltider ligger begge i meal_logs.
// Samme grundlag og samme tal som Kost & mål (nutritionBasis og nutritionWeek), så coachen aldrig ser
// to forskellige snit for samme uge. Uden logs eller uden gyldig læsning: null (intet vises).
// Ordre 4376 (Marc 12. dec.: "sørg for kost delen af appen bliver fuldt gennemarbejdet"): protein i snit og målet
// (atletens kcal_target og protein_target, som Kost & mål) står i samme linje, med 4345's afrunding (kcalTekst, gramTekst).
// Under 3 loggede dage står "for få dage" i stedet for tal.
export const KORT_MIN_DAGE = 3
export function kostUgeTekst(props, athlete, day) {
  const input = { ...props, athlete, today: day }
  const basis = nutritionBasis(input)
  if (basis.state !== 'ready' || !basis.days.size) return null
  const start = `Kost: ${basis.days.size} af 7 dage logget`
  if (basis.days.size < KORT_MIN_DAGE) return `${start}, for få dage`
  const week = nutritionWeek(input, basis)
  if (!week) return start
  const maal = kostMaalModel({ athlete })
  const maalTekst = [maal.kcal !== null && `${kcalTekst(maal.kcal)} kcal`, maal.protein !== null && `${gramTekst(maal.protein)} g protein`].filter(Boolean)
  return `${start}, snit ${kcalTekst(week.kcal)} kcal · ${gramTekst(week.protein)} g protein` +
    (maalTekst.length ? `, mål ${maalTekst.join(' · ')}` : '')
}
