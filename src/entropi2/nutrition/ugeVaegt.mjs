// Ordre 4279 (Marc 15. dec.: samme tal skal stå ens alle steder): én beregning af ugens vægtsnit og ændringen
// mod ugen før for atlet (Kost i dag), coach (KostMaal) og Hjem (Seneste vægte).
// Input er én vejning pr. kalenderdag ({ date: 'YYYY-MM-DD', weight }); hver kalder beholder sin egen
// dagsregel (hvilken række vinder en dag). Ugen er dagen og de seks dage før; ugen før er de syv dage inden.
// Regel: ændringen kræver mindst 2 vejedage i hver uge (VAEGT_MIN_DAGE). Manglende dage fyldes ikke ud.
export const VAEGT_MIN_DAGE = 2
const DAY = 86400000
const tid = date => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(date + 'T00:00:00Z') : NaN
const tal = value => value.toLocaleString('da-DK', { maximumFractionDigits: 1 })

// Skaleret gennemsnit, så selv meget store endelige prøvetal forbliver endelige.
function snit(rows) {
  if (!rows.length) return null
  const scale = Math.max(...rows.map(row => row.weight))
  const value = scale * Math.min(1, rows.reduce((sum, row) => sum + (row.weight / scale) / rows.length, 0))
  return Number.isFinite(value) ? value : null
}

// "0,9 kg lavere end ugen før", "samme som ugen før" under 0,05 kg. Samme ord alle steder.
export function aendringTekst(kg) {
  if (!Number.isFinite(kg)) return null
  const magnitude = Math.abs(kg), tolerance = Number.EPSILON * 1024
  if (magnitude + tolerance < 0.05) return 'samme som ugen før'
  const vist = magnitude < Number.MAX_VALUE / 10 ? Math.round((magnitude + tolerance) * 10) / 10 : magnitude
  return `${tal(vist)} kg ${kg < 0 ? 'lavere' : 'højere'} end ugen før`
}

export function ugeVaegt(dage, today) {
  const end = tid(today)
  const rows = Number.isFinite(end) ? (Array.isArray(dage) ? dage : [])
    .filter(row => Number.isFinite(row?.weight) && row.weight > 0 && tid(row.date) <= end) : []
  const current = rows.filter(row => tid(row.date) >= end - 6 * DAY)
  const previous = rows.filter(row => { const t = tid(row.date); return t >= end - 13 * DAY && t < end - 6 * DAY })
  const average = snit(current), previousAverage = snit(previous)
  const change = current.length >= VAEGT_MIN_DAGE && previous.length >= VAEGT_MIN_DAGE
    && average !== null && previousAverage !== null ? average - previousAverage : null
  return { average, days: current.length, previousAverage, previousDays: previous.length,
    change: Number.isFinite(change) ? change : null, comparison: Number.isFinite(change) ? aendringTekst(change) : null }
}

// Én linje til visning: "Snit 7 dage: 81,5 kg, 0,9 kg lavere end ugen før". Under 2 vejedage i ugen: ingen linje.
export function ugeVaegtLinje(uge) {
  if (!uge || uge.average === null || uge.days < VAEGT_MIN_DAGE) return ''
  return `Snit 7 dage: ${tal(uge.average)} kg${uge.comparison ? `, ${uge.comparison}` : ''}`
}

// 4285: coachens atletkort (athleteCardModel og coachTrackingModel) viser ændringen med samme ord som Kost.
export function vaegtTrendTekst(uge) {
  return uge?.comparison ? `Vægttrend: ${uge.comparison}` : null
}
