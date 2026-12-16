import { parseInputNumber, calendarTime } from '../../athlete/kostNumbers.mjs'
import { ugeVaegt } from './ugeVaegt.mjs'

const positive = value => { const n = parseInputNumber(value); return n > 0 ? n : null }
export const displayNumber = value => value.toLocaleString('da-DK', { maximumFractionDigits: 1 })

// Snapshot totals must be known numbers, including zero. Missing targets stay absent.
export function remainingToday(totals, targets) {
  if (!['kcal', 'protein'].every(key => Number.isFinite(totals?.[key]) && totals[key] >= 0)) return null
  const kcal = positive(targets?.kcal), protein = positive(targets?.protein)
  if (kcal === null && protein === null) return null
  return {
    kcal: kcal === null ? null : Math.max(0, kcal - totals.kcal),
    protein: protein === null ? null : Math.max(0, protein - totals.protein),
  }
}

// Optional general examples; targets alone do not establish a meal plan.
export function startAdvice(targets) {
  const kcal = positive(targets.kcal), protein = positive(targets.protein)
  const tips = []
  if (protein) tips.push(`Ved eksempelvis 4 måltider: cirka ${displayNumber(protein / 4)} g protein pr. måltid.`)
  if (kcal) tips.push(`Ved eksempelvis 4 måltider: cirka ${displayNumber(kcal / 4)} kcal pr. måltid.`)
  return { kcal, protein, tips }
}

// One measurement per calendar day; most recently created valid row wins.
// The week is the screen date and the preceding six days, not the last seven rows.
export function weightSummary(rows, athleteId, date) {
  const end = calendarTime(date), days = new Map()
  for (const row of Array.isArray(rows) ? rows : []) {
    const time = calendarTime(row?.logged_at), weight = positive(row?.weight)
    if (row?.athlete_id !== athleteId || time === null || time > end || !weight) continue
    const prior = days.get(row.logged_at)
    if (!prior || String(row.created_at || '') > String(prior.created_at || '')) days.set(row.logged_at, { ...row, weight })
  }
  const ordered = [...days.values()].sort((a, b) => b.logged_at.localeCompare(a.logged_at))
  // 4279: ugesnit og ændring kommer fra den fælles beregning (samme som coach og Hjem, mindst 2 vejedage).
  const uge = ugeVaegt(ordered.map(row => ({ date: row.logged_at, weight: row.weight })), date)
  const average = uge.average, previousAverage = uge.previousAverage
  return { latest: ordered[0] ? { weight: ordered[0].weight, date: ordered[0].logged_at } : null,
    average: Number.isFinite(average) ? average : null, days: uge.days,
    previousAverage: Number.isFinite(previousAverage) ? previousAverage : null,
    previousDays: uge.previousDays, comparison: uge.comparison }
}
