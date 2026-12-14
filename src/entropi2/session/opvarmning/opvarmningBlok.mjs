// Ordre 4162 (Marc 13. dec.: "lige nu er mine øvelser til opvarmning skrevet ind som alm øvelser og det er
// bare lidt bøvlet at bladre igennem for at komme til top set"). En programøvelse er opvarmning, når navnet
// starter med "Opvarmning:" (coachens ene tryk i Program sætter og fjerner det), eller når en fremtidig
// kolonne is_warmup er true. Opvarmning vises som én blok øverst i passet og tæller ikke som sæt i passet.
const PREFIX = /^\s*(?:opvarmning|opv\.|warm[\s-]?up)(?=$|[\s:.\-–])[\s:.\-–]*/i

export function isWarmupExercise(ex) {
  if (!ex) return false
  if (ex.is_warmup === true) return true
  return typeof ex.name === 'string' && PREFIX.test(ex.name)
}
// Navnet uden markeringen; "Opvarmning" alene bliver stående.
export function warmupName(name) {
  const rest = String(name ?? '').replace(PREFIX, '').trim()
  return rest || 'Opvarmning'
}
// Coachens ene tryk: sætter eller fjerner "Opvarmning: " foran navnet.
export function toggleWarmupName(name) {
  const value = String(name ?? '').trim()
  return PREFIX.test(value) ? warmupName(value) : `Opvarmning: ${value || 'Øvelse'}`
}
// Et minut pr. planlagt sæt, mindst ét pr. øvelse.
export function warmupMinutes(exercises) {
  return (exercises || []).reduce((sum, ex) => sum + Math.max(1, Number.isInteger(ex?.sets) ? ex.sets : 1), 0)
}

// Et pas, hvor alle øvelser er opvarmning, vises som i dag.
function splitSession(session) {
  const exercises = Array.isArray(session?.exercises) ? session.exercises : null
  if (!exercises) return session
  const warmup = exercises.filter(isWarmupExercise)
  if (!warmup.length || warmup.length === exercises.length) return session
  return { ...session, exercises: exercises.filter(ex => !isWarmupExercise(ex)), opvarmning: warmup }
}
const weekCache = new WeakMap(), listCache = new WeakMap()
function splitWeek(week) {
  if (!week || typeof week !== 'object' || !Array.isArray(week.sessions)) return week
  if (weekCache.has(week)) return weekCache.get(week)
  const sessions = week.sessions.map(splitSession)
  const out = sessions.every((s, i) => s === week.sessions[i]) ? week : { ...week, sessions }
  weekCache.set(week, out)
  return out
}
function splitWeeks(weeks) {
  if (!Array.isArray(weeks)) return weeks
  if (listCache.has(weeks)) return listCache.get(weeks)
  const mapped = weeks.map(splitWeek)
  const out = mapped.every((w, i) => w === weeks[i]) ? weeks : mapped
  listCache.set(weeks, out)
  return out
}
// Atletens Hjem og pas: opvarmningsøvelser flyttes fra exercises til session.opvarmning.
// Samme indgang giver samme objekter, så React-effekter og programStamp ser et stabilt program.
export function withWarmupBlocks(props) {
  if (!props || props.enabled !== true) return props
  const allWeeks = splitWeeks(props.allWeeks), currentWeek = splitWeek(props.currentWeek)
  return allWeeks === props.allWeeks && currentWeek === props.currentWeek ? props : { ...props, allWeeks, currentWeek }
}
// Ordre 4168: atletens Program-fane (lukkede prøve-loadere, ingen ny import) henter samme hjælpere herfra.
// HomeSession indlæser modulet via athleteEntry, før AthleteView viser Program.
export const PROGRAM_OPVARMNING_GLOBAL = '__entropiOpvarmning4168'
try { globalThis[PROGRAM_OPVARMNING_GLOBAL] = { withWarmupBlocks, warmupName } } catch { /* intet */ }

// Afkrydsningen er atletens egen huskeseddel på telefonen. Den skriver intet i sæt-loggen,
// så opvarmning aldrig tæller i volumen, tonnage, top set eller fremgang.
const key = sessionId => `entropi_opvarmning_4162:${sessionId}`
const store = storage => storage ?? globalThis.localStorage
export function readWarmupDone(sessionId, storage) {
  try {
    const list = JSON.parse(store(storage)?.getItem(key(sessionId)) || '[]')
    return new Set(Array.isArray(list) ? list.map(String) : [])
  } catch { return new Set() }
}
export function writeWarmupDone(sessionId, ids, storage) {
  try {
    const list = [...ids].map(String)
    if (list.length) store(storage)?.setItem(key(sessionId), JSON.stringify(list))
    else store(storage)?.removeItem(key(sessionId))
    return true
  } catch { return false }
}
