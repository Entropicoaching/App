import { addCalendarDays, calendarDay } from '../../calendarDate.js'
import { draftKey } from '../checkin/weeklyDraft.mjs'

const time = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Copenhagen', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

// Ordre 3856 (Marc 10. dec., dom 3667): check-in følger programugen, også når den ikke starter mandag. Én check-in pr.
// programuge: nøglen er mandagen i kalenderugen, hvor programugen starter (weekly_checkin_v1 kræver mandag), og den
// står hele programugen. Uden en entydig programuge i dag gælder kalenderugens mandag som før.
export function programUgeStart(allWeeks, today) {
  if (!Array.isArray(allWeeks) || typeof today !== 'string') return null
  const weeks = allWeeks.filter(w => w?.id != null && typeof w?.start_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(w.start_date) &&
    w.start_date <= today && today < addCalendarDays(w.start_date, 7))
  return weeks.length === 1 ? weeks[0].start_date : null
}

export function homeCheckInScope(input = {}) {
  if (input.enabled !== true || input.onHoliday) return null
  const { athleteId, now } = input
  if (now == null) return null
  const today = calendarDay(now)
  if (!today) return null
  const fra = programUgeStart(input.allWeeks, today) ?? today
  const weekStart = addCalendarDays(fra, -((new Date(`${fra}T00:00:00Z`).getUTCDay() + 6) % 7))
  const key = draftKey(athleteId, weekStart)
  if (!key) return null
  const parts = Object.fromEntries(time.formatToParts(new Date(typeof now === 'string' && now.length === 10 ? `${now}T12:00:00Z` : now)).map(p => [p.type, p.value]))
  return { key, today, weekStart, minuteOfDay: Number(parts.hour) * 60 + Number(parts.minute) }
}

