// Ordre 2974 (Marc 6. dec.: "weekly check in skal også automatisk komme op når man har udfyldt det sidste
// af ugens træning, så det kan give feedback"). Ren model: ingen læsning ved import.
// Kortets del, hentet med lazy import; den lette ugemodel ligger i checkinAabnerUge.mjs (bundleStoerrelse).
import { WEEKLY } from '../checkin/weeklySend.mjs'
import { draftKey } from '../checkin/weeklyDraft.mjs'
export { checkinVisning, programUge } from './checkinAabnerUge.mjs'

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
// Ordre 2991: smerte tastes i dagsformen (tracking_daily_v1.pain, 0 til 10 som i check-in); ugens højeste foreslås.
export function checkinForslag({ uge, readiness, weekStart, kost, daily }) {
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
  const pains = Array.isArray(daily) ? daily.filter(r => typeof r?.logged_date === 'string' && r.logged_date >= weekStart)
    .map(r => r.pain).filter(v => Number.isInteger(v) && v >= 0 && v <= 10) : []
  if (pains.length) {
    draft.pain = String(Math.max(...pains))
    facts.push(`Smerte: højest ${draft.pain}/10 (${pains.length} ${pains.length === 1 ? 'dag' : 'dage'} i dagsformen)`)
  }
  if (typeof kost === 'string' && kost.trim()) facts.push(kost.trim())
  return { draft, facts }
}
