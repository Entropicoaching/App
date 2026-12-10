import { parseInputNumber, calendarTime } from '../../athlete/kostNumbers.mjs'
import { mealTemplateItems } from '../../athlete/kostSkabeloner.mjs'
import { isDayReceipt } from '../../mealEvidence.mjs'
import { kcalIndenForMaal } from '../analysis/kostDageModPlan.mjs'

// Pure snapshot projection. Dates are ISO calendar dates; malformed dates are ignored.
// Unknown meal data invalidates both daily sums, as in the nutrition controller.
// Targets use snapshot keys (kcal/protein); absent, invalid or zero goals stay unknown.
export function historyDays(historyRows, targets) {
  const goals = Object.fromEntries(['kcal', 'protein'].map(key => {
    const value = parseInputNumber(targets?.[key])
    return [key, value > 0 ? value : null]
  }))
  const days = new Map()
  for (const row of Array.isArray(historyRows) ? historyRows : []) {
    if (isDayReceipt(row) || calendarTime(row?.date) === null) continue
    let day = days.get(row.date)
    if (!day) {
      day = { date: row.date, count: 0, kcal: 0, protein: 0 }
      days.set(row.date, day)
    }
    day.count++
    const meal = mealTemplateItems([row])?.[0]
    if (!meal || isDayReceipt({ meal: meal.meal.trimStart() }) || day.kcal === null) {
      day.kcal = day.protein = null
      continue
    }
    const kcal = day.kcal + meal.kcal, protein = day.protein + meal.protein
    if (!Number.isFinite(kcal) || !Number.isFinite(protein)) {
      day.kcal = day.protein = null
    } else {
      day.kcal = kcal
      day.protein = protein
    }
  }
  return [...days.values()].sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0)
    .map(day => ({ ...day, reached: Object.fromEntries(['kcal', 'protein'].map(key => [
      key, day[key] === null || goals[key] === null ? null
        : key === 'kcal' ? kcalIndenForMaal(day.kcal, goals.kcal) : day[key] + 1e-9 >= goals[key],
    ])) }))
}

// Daily carbohydrate and fat sums, kept apart from historyDays so its day shape stays unchanged.
// A day with any unknown meal data, receipts aside, has no entry, like the kcal/protein sums.
export function historyMacros(historyRows) {
  const days = new Map()
  for (const row of Array.isArray(historyRows) ? historyRows : []) {
    if (isDayReceipt(row) || calendarTime(row?.date) === null) continue
    const meal = mealTemplateItems([row])?.[0]
    const sum = days.has(row.date) ? days.get(row.date) : { carb: 0, fat: 0 }
    if (!meal || isDayReceipt({ meal: meal.meal.trimStart() }) || sum === null) { days.set(row.date, null); continue }
    const carb = sum.carb + meal.carb, fat = sum.fat + meal.fat
    days.set(row.date, Number.isFinite(carb) && Number.isFinite(fat) ? { carb, fat } : null)
  }
  return new Map([...days].filter(([, sum]) => sum !== null))
}

// Mean carbohydrate and fat per logged day between two ISO dates (inclusive). Null when no day is
// logged or any logged day in the span lacks known carb/fat, so the average never hides a gap.
export function macroAverages(historyRows, from, to) {
  const start = calendarTime(from), end = calendarTime(to)
  if (start === null || end === null) return null
  const inSpan = date => { const time = calendarTime(date); return time !== null && time >= start && time <= end }
  const rows = (Array.isArray(historyRows) ? historyRows : []).filter(row => !isDayReceipt(row) && inSpan(row?.date))
  const dates = new Set(rows.map(row => row.date))
  if (!dates.size) return null
  const macros = historyMacros(rows)
  if (macros.size !== dates.size) return null
  const sum = [...macros.values()].reduce((total, day) => ({ carb: total.carb + day.carb / dates.size, fat: total.fat + day.fat / dates.size }), { carb: 0, fat: 0 })
  return Number.isFinite(sum.carb) && Number.isFinite(sum.fat) ? sum : null
}
