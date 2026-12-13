import { calendarTime } from '../../../athlete/kostNumbers.mjs'

// Kostvanen som check-in (U1). Ren model over kostloggens eget snapshot: ingen
// ny tabel, ingen ny læsning. En kostdag er en dato med mindst ét logget måltid
// i meal_logs, samme definition som coachens tal.
export const KOSTDAGE_MAAL = 4
const DAY = 86400000
const fmt = value => new Intl.NumberFormat('da-DK', { maximumFractionDigits: 0 }).format(value)

export function weekStart(date) {
  const time = calendarTime(date)
  if (time === null) return null
  return new Date(time - (new Date(time).getUTCDay() + 6) % 7 * DAY).toISOString().slice(0, 10)
}

export function kostdageIUgen(rows, date) {
  const from = weekStart(date)
  if (!from || !Array.isArray(rows)) return []
  return [...new Set(rows.filter(row => typeof row?.date === 'string' && row.date >= from && row.date <= date).map(row => row.date))].sort()
}

const target = value => typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null

// Én linje feedback ud fra coachens mål (athletes.kcal_target/protein_target
// eller den godkendte plan). Uden mål vises kun dagens egne tal.
export function feedbackLinje({ totals, targets } = {}, { udenEnergi = false } = {}) {
  if (!totals) return 'Dagens tal kan ikke lægges sammen. Tjek måltiderne i kostloggen.'
  const kcal = target(targets?.kcal), protein = target(targets?.protein)
  if (!kcal && !protein) return `I dag: ${fmt(totals.kcal)} kcal og ${fmt(totals.protein)} g protein. Din coach har ikke sat dagsmål endnu.`
  const parts = []
  if (protein) parts.push(totals.protein >= protein * 0.95
    ? `Protein ramt: ${fmt(totals.protein)} af ${fmt(protein)} g.`
    : `Protein ${fmt(totals.protein)} af ${fmt(protein)} g, ${fmt(protein - totals.protein)} g mangler.`)
  // 2858: Kost i dag øverst viser allerede dagens energi mod målet.
  if (kcal && !udenEnergi) parts.push(Math.abs(totals.kcal - kcal) <= kcal * 0.1
    ? `Energi tæt på målet: ${fmt(totals.kcal)} af ${fmt(kcal)} kcal.`
    : `Energi ${fmt(totals.kcal)} af ${fmt(kcal)} kcal.`)
  return parts.join(' ')
}

// 3956: planens egen ugelængde (højst 7) afløser de faste 4, når planen kendes.
export const maalForPlan = planDage => Number.isInteger(planDage) && planDage > 0 ? Math.min(planDage, 7) : KOSTDAGE_MAAL

// 4001: dage tilbage i kalenderugen, i dag medregnet (mandag 7, søndag 1).
const dageTilbage = date => { const time = calendarTime(date); return time === null ? 7 : 7 - (new Date(time).getUTCDay() + 6) % 7 }

export function ugeLinje(dage, date, maal = KOSTDAGE_MAAL) {
  const count = dage.length, today = dage.includes(date)
  if (count >= maal) return `Ugens mål er nået: ${count} kostdage.`
  const rest = maal - count
  const hoved = `${count} af ${maal} kostdage i denne uge.${today ? '' : ' I dag tæller med, når du logger et måltid.'}`
  // 4001: en søndag med 0 af 7 kan ikke nå "7 dage mere"; så siges det, i stedet for et tal, der ikke passer.
  if (rest > dageTilbage(date) - (today ? 1 : 0)) return `${hoved} Ugen slutter søndag, og målet starter forfra mandag.`
  return `${hoved} ${rest === 1 ? 'Én dag mere' : `${rest} dage mere`} til ugens mål.`
}

// 3968: en godkendt plan, der endnu ikke er startet, har ingen måltider i dag og giver derfor ikke planDage.
// Kender kalderen planens dage (planKommende), bruges de før planstart; uden plan er målet uændret 4.
export const maalFoerStart = (planDage, planKommende) => maalForPlan(Number.isInteger(planDage) && planDage > 0 ? planDage : planKommende)

export function kostvane(snapshot, done = false, { udenEnergi = false, planDage, planKommende } = {}) {
  // 3817: uden net ved kold start fejler læsningen; kortet må ikke stå på "Henter" for evigt.
  if (!snapshot?.loaded) return { phase: snapshot?.phase === 'load-error' ? 'load-error' : 'loading' }
  const date = snapshot.date
  const today = snapshot.logs?.length ?? 0
  const rows = [...(snapshot.historyRows ?? []), ...(snapshot.logs ?? []).map(row => ({ date: row.date ?? date }))]
  const dage = kostdageIUgen(rows, date)
  const step = today === 0 ? 1 : done ? 3 : 2
  return { phase: 'ready', date, step, mealsToday: today, yesterday: snapshot.yesterday ?? [],
    feedback: today ? feedbackLinje(snapshot, { udenEnergi }) : '', dage, uge: ugeLinje(dage, date, maalFoerStart(planDage, planKommende)), maal: maalFoerStart(planDage, planKommende), done: done && today > 0,
    busy: snapshot.pending === true }
}

const doneKey = (athleteId, date) => `entropi2:kostvane-faerdig:v1:${encodeURIComponent(athleteId)}:${date}`
export function readDone(storage, athleteId, date) {
  try { return storage?.getItem(doneKey(athleteId, date)) === '1' } catch { return false }
}
export function saveDone(storage, athleteId, date) {
  try { storage.setItem(doneKey(athleteId, date), '1'); return storage.getItem(doneKey(athleteId, date)) === '1' } catch { return false }
}
