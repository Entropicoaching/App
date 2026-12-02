import { calendarDay } from '../calendarDate.js'

// Calendar comparison avoids elapsed-hour errors at either DST transition.
// Unknown dates retain the existing relative week ordering.
export function upcomingProgramWeek(start, fallback = false, now = new Date()) {
  const day = calendarDay(start)
  const today = calendarDay(now)
  return day && today ? day > today : fallback === true
}

export function programDayPreview(exercises = []) {
  const rows = Array.isArray(exercises) ? exercises.filter(Boolean) : []
  const compact = value => String(value ?? '').replace(/\s+/g, ' ').trim()
  return {
    lines: rows.slice(0, 4).map(ex => `${compact(ex.name) || 'Øvelse'}: ${compact(ex.sets) || '?'} x ${compact(ex.reps) || '?'}`),
    more: Math.max(0, rows.length - 4),
  }
}

// Dagens pas (ordre 2827). Ligger her, fordi Program og Hjem deler den, og de lukkede prøve-loadere
// ikke tillader nye imports i Program.
// Ugedag 0-6 (mandag = 0) i Europe/Copenhagen, så Dagens pas og Program
// regner dagen ens uanset enhedens eller serverens tidszone.
const KBH_UGEDAG = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 }
export function ugedagKbh(now = new Date()) {
  const navn = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'Europe/Copenhagen' }).format(now)
  return KBH_UGEDAG[navn]
}

const harUgedag = sess => Number.isInteger(sess?.weekday) && sess.weekday >= 0 && sess.weekday <= 6

// Fælles vælger for Dagens pas og Program: passet med dagens ugedag. Findes
// intet pas i dag (hviledag), er det næste kommende pas i ugen. Pas uden
// ugedag følger den gamle rækkefølge. isOpen afgør, om et pas stadig mangler sæt;
// et pas fra en tidligere dag vælges aldrig (det vises som egen linje).
export function vaelgDagensPas(week, isOpen, now = new Date()) {
  const sessions = week?.sessions || []
  const idag = ugedagKbh(now)
  const iDag = sessions.filter(sess => sess.weekday === idag && (sess.exercises || []).length)
  if (iDag.length) return iDag.find(isOpen)
  return sessions.find(sess => !harUgedag(sess) && isOpen(sess)) || kommendePas(sessions, isOpen, idag)
}

function kommendePas(sessions, isOpen, idag) {
  return sessions.filter(sess => harUgedag(sess) && sess.weekday > idag && isOpen(sess))
    .sort((a, b) => a.weekday - b.weekday)[0]
}

// Program-knappen "Næste pas": dagens pas, og er det klaret, det næste åbne pas senere i ugen,
// ellers et ufærdigt pas fra en tidligere dag.
export function vaelgNaestePas(week, isOpen, now = new Date()) {
  const sessions = week?.sessions || []
  return vaelgDagensPas(week, isOpen, now) || sessions.find(sess => !harUgedag(sess) && isOpen(sess))
    || kommendePas(sessions, isOpen, ugedagKbh(now)) || sessions.find(isOpen)
}

