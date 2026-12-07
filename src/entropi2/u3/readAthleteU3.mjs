import { addCalendarDays, calendarDay } from '../../calendarDate.js'
import { readReadinessShared } from '../tracking/readinessShared.mjs'

// L4 (U3-planen afsnit 1): atletens egne rækker til ugekortet og blok for blok.
// Hver del følger R2: der hentes loft plus 1, og findes række loft plus 1, eller
// fejler læsningen, er delen ukendt, ikke tom.
export const L4_CAPS = Object.freeze({ readiness: 100, meals: 1000, weeks: 60, logs: 1000 })
export const L4_MEAL_COLUMNS = 'id, date, meal, kcal, protein, carb, fat'
export const L4_WEEK_COLUMNS = 'id, week_number, start_date, block_name, athlete_id, sessions(id, exercises(id, name, sets))'
export const L4_LOG_COLUMNS = 'athlete_id, exercise_id, set_number, logged_at, weight, reps_completed, skipped'
const unknown = { state: 'unknown', rows: null }

async function capped(build, cap) {
  try {
    const result = await build().limit(cap + 1)
    if (result?.error || !Array.isArray(result?.data) || result.data.length > cap) return unknown
    return { state: 'ready', rows: result.data }
  } catch {
    return unknown
  }
}

// Ordre 3135: uger og måltider, som AthleteView allerede har hentet, gives som known.weeks og
// known.meals (rækker); så læses de ikke igen. Samme loft og vindue som egen læsning; over loftet er delen ukendt.
function fromKnown(rows, cap) {
  return Array.isArray(rows) && rows.length <= cap ? { state: 'ready', rows } : unknown
}

export async function readAthleteU3(client, athleteId, today, { known = {} } = {}) {
  const day = calendarDay(today)
  if (!client || typeof client.from !== 'function' || !athleteId || !day) {
    return { day, readiness: unknown, meals: unknown, weeks: unknown, logs: unknown }
  }
  const since = addCalendarDays(day, -35)
  const [readiness, meals, weeks] = await Promise.all([
    readReadinessShared(client, athleteId, day).then(result => {
      if (result?.error || !Array.isArray(result?.data)) return unknown
      const rows = result.data.filter(r => r?.logged_date >= since)
      return rows.length > L4_CAPS.readiness ? unknown
        : { state: 'ready', rows: rows.map(r => ({ logged_date: r.logged_date, readiness_score: r.readiness_score })) }
    }, () => unknown),
    known.meals ? fromKnown(known.meals.filter(r => r?.date >= since), L4_CAPS.meals)
      : capped(() => client.from('meal_logs').select(L4_MEAL_COLUMNS)
        .eq('athlete_id', athleteId).gte('date', since).order('date'), L4_CAPS.meals),
    known.weeks ? fromKnown(known.weeks.filter(w => w?.start_date >= addCalendarDays(day, -26 * 7))
      .sort((a, b) => (a.start_date < b.start_date ? -1 : a.start_date > b.start_date ? 1 : 0)), L4_CAPS.weeks)
      : capped(() => client.from('weeks').select(L4_WEEK_COLUMNS)
        .eq('athlete_id', athleteId).gte('start_date', addCalendarDays(day, -26 * 7)).order('start_date'), L4_CAPS.weeks),
  ])
  // Planrettelse: atletens exerciseLogs dækker kun den viste uge og har ikke
  // set_number for tidligere uger. Ugekortets pas og 50 %-reglen (5.3 nr. 5)
  // kræver sætlogs for de seneste programuger, så L4 læser dem her.
  let logs = unknown
  if (weeks.state === 'ready') {
    const recent = addCalendarDays(day, -42)
    const ids = weeks.rows.filter(w => typeof w?.start_date === 'string' && w.start_date >= recent && w.start_date <= day)
      .flatMap(w => (w.sessions ?? []).flatMap(s => (s?.exercises ?? []).map(e => e?.id))).filter(id => id != null)
    logs = ids.length === 0 ? { state: 'ready', rows: [] }
      : await capped(() => client.from('exercise_logs').select(L4_LOG_COLUMNS)
        .eq('athlete_id', athleteId).in('exercise_id', ids).order('logged_at'), L4_CAPS.logs)
  }
  return { day, readiness, meals, weeks, logs }
}

// Fremgang har to monteringer (ugekortet øverst og blok for blok nederst). De
// deler én L4-læsning pr. klient, atlet og dag i højst et minut.
const shared = new WeakMap()
export function readAthleteU3Shared(client, athleteId, today, { now = Date.now(), known = {} } = {}) {
  if (!client || typeof client !== 'object') return readAthleteU3(client, athleteId, today, { known })
  const cache = shared.get(client) ?? new Map()
  shared.set(client, cache)
  const key = `${athleteId}:${calendarDay(today)}:${known.weeks ? 'u' : ''}${known.meals ? 'm' : ''}`
  const hit = cache.get(key)
  if (hit && now - hit.at < 60000) return hit.promise
  const promise = readAthleteU3(client, athleteId, today, { known })
  cache.set(key, { at: now, promise })
  return promise
}
