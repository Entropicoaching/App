import { calendarDay, addCalendarDays } from '../calendarDate.js'
import { weekSessions } from '../entropi2/session/weekSessions.mjs'

// Ordre 4011: coachens Hjem-kort tæller pas efter atletens regel (weekSessions: alle planlagte sæt
// bekræftet eller sprunget over og mindst ét bekræftet), ikke dage med et sæt.
export function pasKlaretTal({ week, exerciseLogs, athleteId, now } = {}) {
  const uge = weekSessions({ week, exerciseLogs, athleteId, now })
  if (uge.dataMissing || !uge.sessions.length || uge.sessions.some(p => p.dataMissing || !p.planned)) return null
  const klaret = uge.sessions.filter(p => p.status === 'klaret' && p.confirmed > 0).length
  const paabegyndt = uge.sessions.filter(p => p.confirmed > 0).length
  const saet = uge.sessions.reduce((n, p) => n + p.confirmed, 0)
  return { klaret, total: uge.sessions.length, paabegyndt, saet }
}

export function pasKlaretKort(tal, plannedPas = null) {
  if (!tal) return { value: plannedPas != null ? `– af ${plannedPas}` : '–', sub: 'henter pas' }
  return { value: `${tal.klaret} af ${tal.total}`, sub: `Påbegyndt ${tal.paabegyndt} · ${tal.saet} sæt` }
}

// Let læsning af atletens aktuelle uge og dens sæt; null ved fejl eller manglende uge.
export async function hentPasKlaret({ client, athleteId, now = new Date() }) {
  const today = calendarDay(now)
  if (!client || !athleteId || !today) return null
  try {
    const { data: uger, error } = await client.from('weeks')
      .select('id, athlete_id, start_date, sessions(id, title, weekday, exercises(id, sets, reps))')
      .eq('athlete_id', athleteId).gte('start_date', addCalendarDays(today, -6)).lte('start_date', today)
    if (error || !Array.isArray(uger) || !uger.length) return null
    const week = uger[uger.length - 1]
    const ids = (week.sessions || []).flatMap(s => (s.exercises || []).map(e => e.id))
    if (!ids.length) return null
    const { data: exerciseLogs, error: logFejl } = await client.from('exercise_logs')
      .select('exercise_id, set_number, skipped, logged_at, athlete_id, reps_completed, weight, note').in('exercise_id', ids)
    if (logFejl || !Array.isArray(exerciseLogs)) return null
    return pasKlaretTal({ week, exerciseLogs, athleteId, now })
  } catch { return null }
}
