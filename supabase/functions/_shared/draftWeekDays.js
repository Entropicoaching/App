// Ordre 3486: dato og ugedage for draft-next-week. Ren logik, så den kan prøves i node.

export const DAY_NAMES = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
const DAY_FROM_PREFIX = {
  man: 'monday', tir: 'tuesday', ons: 'wednesday', tor: 'thursday',
  fre: 'friday', 'lør': 'saturday', lor: 'saturday', 'søn': 'sunday', son: 'sunday',
}

/** Kalenderdato (ÅÅÅÅ-MM-DD) i Europe/Copenhagen; edge-funktionen kører i UTC. */
export function copenhagenDate(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Copenhagen', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now)
}

/** Dagnavn ud fra weekday eller titlens forkortelse; null, når dagen ikke kendes. */
export function dayForSession(session) {
  const weekday = session?.weekday
  if (typeof weekday === 'number' && weekday >= 0 && weekday <= 6) return DAY_NAMES[weekday]
  const key = String(session?.title || '').trim().slice(0, 3).toLowerCase()
  return DAY_FROM_PREFIX[key] || null
}

/**
 * weekday-opdateringer for de oprettede pas. create_program_week sorterer efter dag
 * (ukendt sidst) og beholder input-rækkefølgen ved uafgjort; samme sortering her.
 * Pas uden kendt dag får ingen weekday.
 */
export function sessionWeekdayUpdates(payloadSessions, dbSessions) {
  const dayIndex = session => DAY_NAMES.indexOf(String(session?.day || '').toLowerCase())
  const sorted = (payloadSessions || [])
    .map((session, index) => ({ weekday: dayIndex(session), index }))
    .sort((a, b) => ((a.weekday < 0 ? 99 : a.weekday) - (b.weekday < 0 ? 99 : b.weekday)) || a.index - b.index)
  const updates = []
  sorted.forEach((item, order) => {
    if (item.weekday < 0) return
    const db = (dbSessions || []).find(session => session.session_order === order)
    if (db) updates.push({ id: db.id, weekday: item.weekday })
  })
  return updates
}
