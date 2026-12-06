// Ordre 2974 (Marc 6. dec.: "weekly check in skal også automatisk komme op når man har udfyldt det sidste
// af ugens træning, så det kan give feedback"). Ren model: ingen læsning ved import.
import { addCalendarDays } from '../../calendarDate.js'
import { weekSessions } from '../session/weekSessions.mjs'
import { WEEKLY } from '../checkin/weeklySend.mjs'
import { draftKey } from '../checkin/weeklyDraft.mjs'

// Programugen, der indeholder i dag, og om alle dens planlagte pas er adresseret (klaret eller sprunget).
// null, når ugen ikke kan afgøres sikkert; så vises intet nyt.
export function programUge(props = {}) {
  if (props.enabled !== true || props.onHoliday || props.programLoading || props.programError ||
      props.offlineSnapshotAt != null || !Array.isArray(props.allWeeks) || !Array.isArray(props.exerciseLogs)) return null
  const today = weekSessions({ now: props.now }).today
  if (!today) return null
  const weeks = props.allWeeks.filter(w => typeof w?.start_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(w.start_date) &&
    w.start_date <= today && today < addCalendarDays(w.start_date, 7))
  if (weeks.length !== 1 || weeks[0].id == null) return null
  const result = weekSessions({ week: weeks[0], exerciseLogs: props.exerciseLogs, athleteId: props.athleteId, now: props.now,
    pendingSyncKeys: props.pendingSyncKeys, parkedSets: props.parkedSets })
  if (result.dataMissing || !result.sessions.length || result.sessions.some(s => s.dataMissing || !(s.planned > 0))) return null
  const addressed = result.sessions.filter(s => s.done === s.planned).length
  const confirmed = result.sessions.filter(s => s.done === s.planned && s.confirmed > 0).length
  return { weekId: weeks[0].id, start: result.start, end: result.end, today,
    total: result.sessions.length, addressed, confirmed, allDone: addressed === result.sessions.length }
}

// Det varige signal: atleten lukkede det automatisk åbnede check-in for ugen. Én nøgle pr. atlet og mandag.
export function lukketKey(athleteId, weekStart) {
  const key = draftKey(athleteId, weekStart)
  return key ? key.replace('entropi2:checkin:v1:', 'entropi2:checkin:aabner:v1:') : null
}
const storageFor = supplied => supplied === undefined ? globalThis.localStorage : supplied
export function erLukket(athleteId, weekStart, storage) {
  const key = lukketKey(athleteId, weekStart)
  try { return !!key && storageFor(storage).getItem(key) === 'lukket' } catch { return false }
}
export function saetLukket(athleteId, weekStart, storage) {
  const key = lukketKey(athleteId, weekStart)
  try { if (key) storageFor(storage).setItem(key, 'lukket') } catch { /* uden lager står linjen kun, til Hjem genindlæses */ }
}

// Hvad Hjem viser: 'aaben' (formen åbner selv), 'linje' ("Ugens check-in mangler") eller null.
// sendt: true/false fra telefon og server; null betyder ukendt (læsning fejlede eller venter), og så vises intet.
export function checkinVisning({ uge, sendt, lukket }) {
  if (!uge || sendt !== false) return null
  if (uge.allDone) return lukket ? 'linje' : 'aaben'
  return uge.today === uge.end ? 'linje' : null
}

// Er ugens række allerede hos coachen? 'sendt' | 'ikke-sendt' | 'fejl'. Mangler tabellen, kan der ikke sendes: 'fejl'.
export async function laesUgeSendt({ client, athleteId, weekStart }) {
  if (!client || typeof client.from !== 'function') return 'fejl'
  try {
    const result = await client.from(WEEKLY).select('week_start').eq('athlete_id', athleteId).eq('week_start', weekStart).limit(1)
    if (result?.error) return 'fejl'
    return Array.isArray(result?.data) ? (result.data.length > 0 ? 'sendt' : 'ikke-sendt') : 'fejl'
  } catch { return 'fejl' }
}

const halv = n => Math.round(n * 2) / 2
const snit = (rows, key) => {
  const values = rows.map(r => r?.[key]).filter(v => typeof v === 'number' && Number.isFinite(v))
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null
}
const decimal = value => String(value).replace('.', ',')

// Forslag fra det, appen allerede ved: dagsform i ugen giver søvn, energi og stress; pas og kost står som linjer.
// Kun felter med gyldige værdier foreslås; resten svarer atleten selv på.
export function checkinForslag({ uge, readiness, weekStart, kost }) {
  const facts = []
  if (uge) facts.push(`Pas: ${uge.confirmed} af ${uge.total} klaret${uge.addressed > uge.confirmed ? `, ${uge.addressed - uge.confirmed} sprunget over` : ''}`)
  const draft = {}
  const rows = readiness?.status === 'ready' && Array.isArray(readiness.readinessRows)
    ? readiness.readinessRows.filter(r => typeof r?.logged_date === 'string' && r.logged_date >= weekStart) : []
  const sleep = snit(rows, 'sleep_hours'), energy = snit(rows, 'energy'), stress = snit(rows, 'stress')
  if (sleep !== null && sleep >= 0 && sleep <= 24) draft.sleep = String(halv(sleep))
  if (energy !== null && energy >= 1 && energy <= 5) draft.energy = String(Math.round(energy))
  if (stress !== null && stress >= 1 && stress <= 5) draft.stress = String(Math.round(stress))
  if (rows.length) facts.push(`Dagsform: ${rows.length} ${rows.length === 1 ? 'dag' : 'dage'} logget${
    draft.sleep ? `, søvn ${decimal(draft.sleep)} t i snit` : ''}${draft.energy ? `, energi ${draft.energy}/5` : ''}`)
  if (typeof kost === 'string' && kost.trim()) facts.push(kost.trim())
  return { draft, facts }
}
