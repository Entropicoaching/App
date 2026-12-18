// Ordre 4411 (Marc 18. dec.: "Ugentlig review ét sted"): findes atletens næste uge ikke, når coachen trykker "Justér
// næste uge", laves den straks med den eksisterende vej bag "Næste træningsuge" (copyWeek med startDate, ingen ny
// skrivevej) som kopi af den seneste uge med øvelser, og 4406's forslag står ved hovedløftene. Ren logik, så den kan
// prøves i node; ingen import fra ugeReviewNaeste4406.mjs, som bruger denne.
import { addCalendarDays } from '../../calendarDate.js'

const DATO = /^\d{4}-\d{2}-\d{2}/
const harOevelser = w => (Array.isArray(w?.sessions) ? w.sessions : []).some(s => Array.isArray(s?.exercises) && s.exercises.length > 0)

/** Ugen der skal laves efter reviewet: { start, kilde }. Null, når den findes, eller når coachen selv må afgøre det. */
export function lavNaesteUgeValg(weeks, r) {
  const fra = r?.uge?.fra
  if (!Array.isArray(weeks) || !weeks.length || !DATO.test(fra ?? '')) return null
  // Som Næste træningsuge: uger uden dato afgøres af coachen selv.
  if (weeks.some(w => !DATO.test(w?.start_date ?? ''))) return null
  const start = addCalendarDays(fra.slice(0, 10), 7)
  // En uge der allerede dækker eller ligger efter mandagen er coachens egen plan; den røres ikke.
  if (weeks.some(w => addCalendarDays(w.start_date.slice(0, 10), 6) >= start)) return null
  const kilde = weeks.filter(harOevelser)
    .sort((a, b) => b.start_date.localeCompare(a.start_date) || Number(b.week_number) - Number(a.week_number))[0]
  return kilde ? { start, kilde } : null
}
