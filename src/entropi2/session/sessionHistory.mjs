import { foldNavn } from '../../exerciseNames.js'
import { erAntagetSaet } from '../../exerciseProgress.js'

const number = value => {
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d+(?:\.\d+)?$/.test(value.trim()))) return null
  const n = Number(value)
  return Number.isFinite(n) && n >= 0 ? n : null
}
const decimal = new Intl.NumberFormat('da-DK', { maximumFractionDigits: 10 })
const date = new Intl.DateTimeFormat('da-DK', { day: 'numeric', month: 'short', timeZone: 'Europe/Copenhagen' })

// Only already supplied exerciseLogs; IDs are deliberately not matched by name.
// Rows without athlete_id follow the controller's existing athlete-scoped contract.
// now is explicit so lookup and calendar boundaries are deterministic and pure.
// Ordre 2072: uden egne logs for øvelsen i ugen bruges seneste sæt af samme (foldede) navn fra
// p.lastSetsByName, som HomeSession læser én gang pr. atlet; id'et vinder altid, når det har et sæt.
export function lastSetLine(p, exerciseId, now, name) {
  if (!p.athleteId || !exerciseId || !Number.isFinite(now)) return null
  return latestLine(p, exerciseId, now, p.exerciseLogs || [], row => row?.exercise_id === exerciseId) ||
    (typeof name === 'string' && name.trim() && p.lastSetsByName
      ? latestLine(p, exerciseId, now, p.lastSetsByName[foldNavn(name.trim())] || [], () => true, false) : null)
}

function latestLine(p, exerciseId, now, rows, ownRow, own = true) {
  let latest = null
  for (const row of rows) {
    if (!row || !ownRow(row) || row.skipped || row._optimistic ||
        (row.athlete_id != null && row.athlete_id !== p.athleteId)) continue
    const key = `${row.exercise_id}_${row.set_number}`
    if (own && ((p.pendingSyncKeys || []).includes(key) ||
        (p.parkedSets || []).some(s => s.exerciseId === exerciseId && s.setNumber === row.set_number))) continue
    // Require a timestamp with an explicit offset; never interpret an ambiguous local date.
    if (typeof row.logged_at !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(row.logged_at)) continue
    const calendar = row.logged_at.slice(0, 10)
    const day = Date.parse(`${calendar}T00:00:00Z`)
    if (!Number.isFinite(day) || new Date(day).toISOString().slice(0, 10) !== calendar) continue
    const at = Date.parse(row.logged_at), weight = number(row.weight), reps = number(row.reps_completed)
    const antaget = erAntagetSaet(row)  // Ordre 3318: planens RPE er ikke målt
    const rpe = antaget || row.rpe_actual == null || row.rpe_actual === '' ? null : number(row.rpe_actual)
    if (!Number.isFinite(at) || at > now || weight == null || !Number.isSafeInteger(reps) || reps < 1 ||
        (!antaget && row.rpe_actual != null && row.rpe_actual !== '' && (rpe == null || rpe > 10))) continue
    if (!latest || at > latest.at || (at === latest.at && Number(row.set_number) > Number(latest.row.set_number)))
      latest = { row, at, weight, reps, rpe }
  }
  if (!latest) return null
  const { at, weight, reps, rpe } = latest
  return `Sidst: ${decimal.format(weight)} kg × ${reps} · RPE ${rpe == null ? 'ikke angivet' : decimal.format(rpe)} (${date.format(at)})`
}

// Ordre 3839: sidste gangs vægt for øvelsens navn (seneste gyldige sæt i p.lastSetsByName), kun til forudfyldning af første sæt.
export function lastWeightByName(p, name) {
  if (!p?.athleteId || typeof name !== 'string' || !name.trim() || !p.lastSetsByName) return null
  let latest = null
  for (const row of p.lastSetsByName[foldNavn(name.trim())] || []) {
    if (!row || row.skipped || row._optimistic || (row.athlete_id != null && row.athlete_id !== p.athleteId)) continue
    const at = Date.parse(row.logged_at), weight = number(row.weight), reps = number(row.reps_completed)
    if (!Number.isFinite(at) || weight == null || !Number.isSafeInteger(reps) || reps < 1) continue
    if (!latest || at > latest.at || (at === latest.at && Number(row.set_number) > Number(latest.set))) latest = { at, weight, set: row.set_number }
  }
  return latest ? String(latest.weight) : null
}
