import { calendarDay } from '../../calendarDate.js'
import { calendarTime } from '../../athlete/kostNumbers.mjs'
import { ugenErHel } from '../ugenErHel.mjs'

// Ordre 2902: Hjem siger med én linje, at næste uges program er lagt. Samme programuger som Program (allWeeks), ingen ny læsning.
// En uge tæller, når den starter efter i dag (dato), eller uden dato har højere ugenummer end den aktive, og har mindst ét pas med øvelser.
export function naesteUgeKlar({ allWeeks, currentWeek, now = new Date() } = {}) {
  const today = calendarDay(now)
  if (!today || !Array.isArray(allWeeks) || !currentWeek) return null
  const harPas = w => Array.isArray(w?.sessions) && w.sessions.some(s => Array.isArray(s?.exercises) && s.exercises.length > 0)
  const active = allWeeks.find(w => w?.id != null && w.id === currentWeek.id)
  const fremtidig = w => {
    if (!w || w === active || w.id === currentWeek.id) return false
    if (calendarTime(w.start_date) !== null) return w.start_date > today
    return !w.start_date && Number.isInteger(w.week_number) && Number.isInteger(currentWeek.week_number) && w.week_number > currentWeek.week_number
  }
  const naeste = allWeeks.filter(w => fremtidig(w) && harPas(w))
    .sort((a, b) => (a.week_number ?? 0) - (b.week_number ?? 0) || String(a.start_date).localeCompare(String(b.start_date)))[0]
  // 3790 (3775 fund 2): Hjem lover ikke en uge, der kun er delvist sendt (samme regel som coachens Oversigt og Program).
  if (naeste && !ugenErHel(naeste, allWeeks)) return null
  return naeste ?? null
}
