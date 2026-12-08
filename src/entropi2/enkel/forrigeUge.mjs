// Ordre 3262: om mandagen er den aktive uge den nye, så et glemt pas fra forrige uge (typisk søndag) forsvinder fra Enkel visning.
// Ren model og ét læsende opslag: forrige uges pas uden en eneste log. Intet skrives her; "Pas lavet" bruger samme skriver som ugens pas.
import { calendarDay, addCalendarDays } from '../../calendarDate.js'
import { pasStatus } from './enkelPas.mjs'

const MANDAG = 1

// Forrige uge, kun om mandagen og kun når begge uger har en startdato med præcis 7 dage imellem.
export function forrigeUgeMandag({ allWeeks, currentWeek, now = new Date() } = {}) {
  const i = calendarDay(now)
  const start = calendarDay(currentWeek?.start_date)
  if (!i || !start || i !== start || new Date(i + 'T00:00:00Z').getUTCDay() !== MANDAG) return null
  const foer = addCalendarDays(start, -7)
  return (Array.isArray(allWeeks) ? allWeeks : []).find(w => w && w.id !== currentWeek.id && calendarDay(w.start_date) === foer) ?? null
}

const pasMedOevelser = week => (Array.isArray(week?.sessions) ? week.sessions : []).filter(se => Array.isArray(se?.exercises) && se.exercises.length > 0)

export const oevelsesIds = week => pasMedOevelser(week).flatMap(se => se.exercises.map(e => e.id)).filter(Boolean)

// Forrige uges pas, hvor ingen sæt har en række (hverken logget eller sprunget over).
export function pasUdenLogs(week, logs) {
  return pasMedOevelser(week).filter(se => {
    const { planned, done } = pasStatus(se, logs)
    return planned > 0 && done === 0
  })
}

// Atletens egne rækker for forrige uges øvelser. Fejl giver null (så vises intet kort). Klienten hentes først ved kald.
export async function readForrigeUgeLogs({ athleteId, week, client } = {}) {
  const ids = oevelsesIds(week)
  if (typeof athleteId !== 'string' || !athleteId.trim() || ids.length === 0) return null
  try {
    const database = client ?? (await import('../../supabase.js')).supabase
    const page = await database.from('exercise_logs').select('exercise_id, set_number').eq('athlete_id', athleteId).in('exercise_id', ids)
    return page?.error || !Array.isArray(page?.data) ? null : page.data
  } catch { return null }
}
