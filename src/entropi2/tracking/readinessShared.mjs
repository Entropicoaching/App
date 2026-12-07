import { addCalendarDays } from '../../calendarDate.js'

// Ordre 3135: Egne tal (28 dage) og ugekortet (35 dage) læste hver sin readiness_logs. Ét kald med
// begge læsningers kolonner, de seneste 35 dage; hver læser tager sit udsnit og sin egen grænse.
export const READINESS_SHARED_CAP = 500
export const READINESS_SHARED_COLUMNS = 'id,athlete_id,logged_date,sleep_hours,energy,motivation,stress,soreness_level,readiness_score'
const shared = new WeakMap()

export function readReadinessShared(client, athleteId, day) {
  const since = addCalendarDays(day, -35)
  const read = () => client.from('readiness_logs').select(READINESS_SHARED_COLUMNS).eq('athlete_id', athleteId)
    .gte('logged_date', since).order('logged_date').order('id').limit(READINESS_SHARED_CAP)
  if (!client || typeof client !== 'object') return Promise.resolve(read())
  if (!shared.has(client)) shared.set(client, new Map())
  const cache = shared.get(client), key = `${athleteId}|${day}`
  // Kun læsninger, der kører samtidig, deler svar; en ny læsning (genforsøg, ny dag) henter igen.
  if (cache.has(key)) return cache.get(key)
  const promise = Promise.resolve(read())
  cache.set(key, promise)
  const slip = () => { if (cache.get(key) === promise) cache.delete(key) }
  promise.then(slip, slip)
  return promise
}
