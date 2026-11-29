import { calendarDay, addCalendarDays } from '../../../calendarDate.js'

const validId = value => typeof value === 'string' && value.trim().length > 0
const day = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  ? calendarDay(value) : null
const positive = value => typeof value === 'number' && Number.isFinite(value) && value > 0
const mean = values => values.reduce((sum, value) => sum + value / values.length, 0)

// A ready source promises a complete, confirmed snapshot for the stated period.
// Each row must still carry the exact athlete_id. No IO, clock or mutation.
function sourceRows(source, athleteId, start, end) {
  if (!start || !validId(athleteId)) return { state: 'unavailable', rows: [] }
  if (source?.state !== 'ready' || !Array.isArray(source.rows)) {
    return { state: source?.state === 'loading' ? 'loading'
      : source?.state === 'error' ? 'error' : 'unavailable', rows: [] }
  }
  const rows = source.rows.filter(row => row && row.athlete_id === athleteId &&
    row._optimistic !== true && row.pending !== true && day(row.date) &&
    row.date >= start && row.date <= end)
  return { state: 'ready', rows }
}

// Repeated identical observations count once; conflicting identities/dates are
// omitted entirely, so input order can never determine the displayed result.
function unique(rows, key, signature) {
  const groups = new Map()
  for (const row of rows) {
    const k = key(row)
    if (!k) continue
    const group = groups.get(k) || new Map()
    group.set(JSON.stringify(signature(row)), row)
    groups.set(k, group)
  }
  return [...groups.values()].filter(group => group.size === 1).map(group => [...group.values()][0])
}

export function mineDataModel({ athleteId, today, sessions, records, nutritionDays, weights } = {}) {
  const end = day(today), start = end ? addCalendarDays(end, -27) : null
  const read = source => sourceRows(source, athleteId, start, end)
  const sessionSource = read(sessions), recordSource = read(records)
  const nutritionSource = read(nutritionDays), weightSource = read(weights)
  const done = unique(sessionSource.rows, r => validId(r.id) ? r.id : null,
    r => [r.date, r.status, r.rating]).filter(r => r.status === 'completed')
  const completed = done.length
  // Ordre 2550: snit af atletens egen vurdering (1 til 5); null og ugyldige ignoreres, mindst 2 vurderede pas.
  const rated = done.map(r => r.rating).filter(v => Number.isInteger(v) && v >= 1 && v <= 5)
  const rating = rated.length >= 2
    ? { count: rated.length, average: Math.round(rated.reduce((sum, v) => sum + v, 0) / rated.length * 10) / 10 } : null
  const sets = unique(recordSource.rows, r => validId(r.id) ? r.id : null,
    r => [r.date, r.exerciseId, r.exercise, r.weightKg, r.reps])
    .filter(r => validId(r.exerciseId) && validId(r.exercise) && positive(r.weightKg) &&
      Number.isSafeInteger(r.reps) && r.reps > 0)
  const best = new Map()
  for (const row of sets) {
    const prev = best.get(row.exerciseId)
    if (!prev || row.weightKg > prev.weightKg ||
      (row.weightKg === prev.weightKg && row.reps > prev.reps) ||
      (row.weightKg === prev.weightKg && row.reps === prev.reps &&
        (row.date < prev.date || (row.date === prev.date && row.id < prev.id)))) {
      best.set(row.exerciseId, row)
    }
  }
  const lifts = [...best.values()].sort((a, b) => a.exerciseId.localeCompare(b.exerciseId))
    .map(r => ({ exerciseId: r.exerciseId, exercise: r.exercise, date: r.date,
      weightKg: r.weightKg, reps: r.reps }))
  const days = unique(nutritionSource.rows, r => r.date, r => [r.goalMet])
  const assessed = days.filter(r => typeof r.goalMet === 'boolean')
  // Ordre 2541: gennemsnit pr. logget dag. Protein kun når alle tællede dage har protein.
  const intakeDays = days.filter(r => typeof r.kcal === 'number' && Number.isFinite(r.kcal))
  const withProtein = intakeDays.every(r => typeof r.protein === 'number' && Number.isFinite(r.protein))
  const avg = key => intakeDays.reduce((sum, r) => sum + r[key], 0) / intakeDays.length
  const intake = nutritionSource.state === 'ready' && intakeDays.length >= 4
    ? { days: intakeDays.length, kcal: Math.round(avg('kcal') / 10) * 10,
      protein: withProtein ? Math.round(avg('protein')) : null } : null
  const weightDays = unique(weightSource.rows, r => r.date, r => [r.kg])
    .filter(r => positive(r.kg))
  const weeks = start ? Array.from({ length: 4 }, (_, i) => {
    const from = addCalendarDays(start, i * 7), to = addCalendarDays(from, 6)
    const values = weightDays.filter(r => r.date >= from && r.date <= to).map(r => r.kg)
    return { start: from, end: to, count: values.length, kg: values.length ? mean(values) : null }
  }) : []
  const observed = weeks.filter(w => w.kg !== null)
  const delta = observed.length >= 2 ? observed.at(-1).kg - observed[0].kg : null
  // Ordre 2532b: ændring mod ugen før kun når begge uger har mindst 4 vejedage.
  const [prev, latest] = weeks.slice(-2)
  const shiftKg = prev && latest.count >= 4 && prev.count >= 4
    ? Math.round((latest.kg - prev.kg) * 10) / 10 : null
  return {
    start, end,
    sessions: { state: sessionSource.state, completed: sessionSource.state === 'ready' ? completed : null,
      rating: sessionSource.state === 'ready' ? rating : null },
    records: { state: recordSource.state, lifts },
    nutrition: { state: nutritionSource.state, loggedDays: days.length,
      assessedDays: assessed.length, unknownDays: days.length - assessed.length,
      goalDays: nutritionSource.state === 'ready' ? assessed.filter(r => r.goalMet).length : null },
    intake,
    weight: { state: weightSource.state, weeks, recordedDays: weightDays.length,
      deltaKg: delta, shiftKg, from: observed[0]?.start ?? null, to: observed.at(-1)?.start ?? null },
  }
}

export function mineDataVisibility(model, showRecords = true) {
  const { sessions, records, nutrition, weight } = model
  const sources = [sessions, nutrition, weight, ...(showRecords ? [records] : [])]
  return {
    sessions: sessions.state === 'ready' && sessions.completed > 0,
    records: showRecords && records.state === 'ready' && records.lifts.length > 0,
    nutrition: nutrition.state === 'ready' && nutrition.loggedDays > 0,
    weight: weight.state === 'ready' && weight.recordedDays > 0,
    error: sources.some(source => source.state === 'error'),
  }
}
export const hasMineData = (model, showRecords = true) =>
  Object.values(mineDataVisibility(model, showRecords)).some(Boolean)
