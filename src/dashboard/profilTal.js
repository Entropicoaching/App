import { dataEnoughEnabled, weightWindows } from '../dataEnough.mjs'
import { parseInputNumber, finiteMean } from '../inputValues.js'
import { erAntagetSaet } from '../exerciseProgress.js'
import { calendarDay, calendarDaysBetween } from '../calendarDate.js'

// ORDRE 377: flyttet uændret fra src/Dashboard.jsx (se docs/DASHBOARD-KORT.md).
// Tal til profilen, regnet i hvert render ud fra hentede data: aktuel
// kropsvægt og ugetrend, sidste sæt pr. øvelse og bedste log i samme
// rep-zone (bestLog til ProgramTab). Fabrik: Dashboard kalder den i hvert render.

export function lavProfilTal({
  athleteLogs, athleteWeightLogs,
}) {
  athleteLogs = (athleteLogs || []).filter(Boolean)
  athleteWeightLogs = (athleteWeightLogs || []).filter(l => l && parseInputNumber(l.weight) > 0)
    .map(l => ({ ...l, weight: parseInputNumber(l.weight) }))
  const roundedMean = values => {
    const mean = finiteMean(values)
    return mean <= Number.MAX_VALUE / 10 ? Math.round(mean * 10) / 10 : mean
  }
  const currentWeight = (() => {
    if (!athleteWeightLogs.length) return null
    if (dataEnoughEnabled()) return [...athleteWeightLogs].sort((a, b) => b.logged_at.localeCompare(a.logged_at))[0].weight
    const recent = athleteWeightLogs.slice(0, 5).map(l => l.weight)
    if (recent.length >= 5) {
      const sorted = [...recent].sort((a, b) => a - b)
      return sorted[Math.floor(sorted.length / 2)]
    }
    return roundedMean(recent)
  })()

  const weightTrend = (() => {
    if (dataEnoughEnabled()) return weightWindows(athleteWeightLogs, new Date().toLocaleDateString('en-CA')).diff
    if (athleteWeightLogs.length < 2) return null
    // Ordre 3460: logged_at er en dansk kalenderdato; new Date('YYYY-MM-DD') er UTC midnat og flyttede
    // vejningen for 7 dage siden mellem ugerne omkring midnat. Nu tæller dagenes alder: 0 til 6 og 7 til 13.
    const today = calendarDay()
    const age = l => calendarDaysBetween(calendarDay(String(l.logged_at ?? '').slice(0, 10)), today)
    const thisWeek = athleteWeightLogs.filter(l => { const d = age(l); return d !== null && d >= 0 && d <= 6 }).map(l => l.weight)
    const prevWeek = athleteWeightLogs.filter(l => { const d = age(l); return d !== null && d >= 7 && d <= 13 }).map(l => l.weight)
    if (!thisWeek.length || !prevWeek.length) return null
    const thisAvg = finiteMean(thisWeek)
    const prevAvg = finiteMean(prevWeek)
    const difference = thisAvg - prevAvg
    return Math.abs(difference) <= Number.MAX_VALUE / 10 ? Math.round(difference * 10) / 10 : difference
  })()

  const lastLogPerExercise = Object.create(null)
  for (const log of athleteLogs) {
    const name = log.exercises?.name
    if (name && (log.weight > 0 || log.reps_completed > 0)) {
      if (!lastLogPerExercise[name]) lastLogPerExercise[name] = []
      lastLogPerExercise[name].push({ weight: log.weight, reps_completed: log.reps_completed, logged_at: log.logged_at,
        // Ordre 3317: Pas lavet viser stadig vægt og reps, men planens RPE er ikke atletens (tom, ikke 0).
        rpe_actual: erAntagetSaet(log) ? null : log.rpe_actual })
    }
  }

  function repZone(r) {
    const n = parseInt(r) || 0
    if (n <= 3) return 0
    if (n <= 6) return 1
    if (n <= 10) return 2
    return 3
  }

  function bestLog(name, plannedReps) {
    const logs = lastLogPerExercise[name]
    if (!logs?.length) return null
    const planned = parseInt(plannedReps) || 0
    if (planned > 0) {
      const zone = repZone(planned)
      const sameZone = logs.filter(l => repZone(l.reps_completed) === zone)
      if (sameZone.length > 0) return sameZone[0]
    }
    return logs[0]
  }

  return {
    currentWeight, weightTrend, lastLogPerExercise, repZone, bestLog,
  }
}
