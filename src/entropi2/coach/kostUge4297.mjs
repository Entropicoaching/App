import { nutritionBasis, nutritionWeek } from '../kostMaal/nutritionWeek.mjs'

// Ordre 4297: atletkortets kostlinje under vægtlinjen, fx "Kost: 5 af 7 dage logget, snit 2.350 kcal".
// Ingen ny læsning: forsidens ene kostlæsning (meal_logs for alle coachens atleter, de seneste 7 dage,
// coachNutritionRead). "Spist som planlagt" og egne måltider ligger begge i meal_logs.
// Samme grundlag og samme tal som Kost & mål (nutritionBasis og nutritionWeek), så coachen aldrig ser
// to forskellige snit for samme uge. Uden logs eller uden gyldig læsning: null (intet vises).
export function kostUgeTekst(props, athlete, day) {
  const input = { ...props, athlete, today: day }
  const basis = nutritionBasis(input)
  if (basis.state !== 'ready' || !basis.days.size) return null
  const week = nutritionWeek(input, basis)
  return `Kost: ${basis.days.size} af 7 dage logget` +
    (week ? `, snit ${Math.round(week.kcal).toLocaleString('da-DK')} kcal` : '')
}
