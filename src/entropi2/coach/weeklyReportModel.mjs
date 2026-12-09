import { adaptCoachState, hasUndatedPlannedWeek } from './coachModel.mjs'
import { erAntagetSaet } from '../../exerciseProgress.js'
import { activityDay } from '../../dashboard/coachInactive.mjs'
import { parseInputNumber } from '../../athlete/kostNumbers.mjs'
import { planSource } from './coachNutrition.mjs'
import { proteinDageModPlan, makroDageModPlan } from '../analysis/kostDageModPlan.mjs'

const ordinal = day => Date.parse(day + 'T00:00:00Z') / 86400000
const civil = day => typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) && activityDay(day) === day
const id = value => typeof value === 'string' && value.trim().length > 0
const scope = values => Array.isArray(values) && values.every(id) && new Set(values).size === values.length

// Same receipt and meal rules as coachNutrition; no four-day display threshold.
// Unknown batches never become zero logged days. Confirmation rows are metadata.
function nutritionDays(props, data) {
  const result = new Map(), source = props.coachNutrition, context = props.readContext
  if (!data.rosterReady || !civil(data.day) || !scope(context?.athleteIds) ||
    source?.coachId !== context.coachId || source.day !== data.day ||
    !scope(source.athleteIds) || source.athleteIds.length !== context.athleteIds.length ||
    !context.athleteIds.every(a => source.athleteIds.includes(a)) ||
    source.state !== 'ready' || source.complete !== true || !civil(source.from) ||
    ordinal(source.from) !== ordinal(data.day) - 6 || source.through !== data.day ||
    !Array.isArray(source.rows) || !Array.isArray(source.targets)) return result
  const allowed = new Set(source.athleteIds), totals = new Map(), targets = new Map(), seen = new Set()
  // Ordre 3496: en ugyldig kostrække gør kun den ene atlets kost ukendt; de andre beholder deres tal.
  const bad = new Set()
  for (const row of source.rows) {
    if (!allowed.has(row?.athlete_id)) return result
    const who = row.athlete_id
    if (bad.has(who)) continue
    if (!id(row.id) || seen.has(row.id) || !civil(row.date) || row.date < source.from || row.date > data.day) { bad.add(who); continue }
    seen.add(row.id)
    if (typeof row.meal === 'string' && row.meal.trimStart().startsWith('[appData2-day-v1]')) continue
    const protein = parseInputNumber(row.protein), kcal = parseInputNumber(row.kcal)
    if (typeof row.meal !== 'string' || !row.meal.trim() || protein === null || kcal === null) { bad.add(who); continue }
    if (!totals.has(who)) totals.set(who, new Map())
    const days = totals.get(who), sum = days.get(row.date) || { protein: 0, kcal: 0 }
    sum.protein += protein; sum.kcal += kcal
    if (!Number.isFinite(sum.protein) || !Number.isFinite(sum.kcal)) { bad.add(who); continue }
    days.set(row.date, sum)
  }
  for (const target of source.targets) {
    if (!allowed.has(target?.athlete_id) || targets.has(target.athlete_id)) return result
    targets.set(target.athlete_id, target)
  }
  // Ordre 1596: dage under godkendt kostplan tælles mod planens protein (samme dagsvurdering som
  // kostlinjen, 1588); øvrige dage, også i dag, mod profilens mål. De to tal blandes aldrig.
  const planned = planSource(source, data.day)
  for (const athlete of data.athletes) {
    if (bad.has(athlete.id)) continue
    const days = totals.get(athlete.id) || new Map()
    const goal = parseInputNumber(targets.get(athlete.id)?.protein_target)
    const entry = planned.get(athlete.id)
    const hits = entry ? proteinDageModPlan({ planDays: entry.planDays, meals: entry.meals, today: data.day }) : new Map()
    const planDates = [...days.keys()].filter(date => hits.has(date))
    if (!planDates.length) {
      result.set(athlete.id, { logged: days.size, proteinGoal: goal > 0 ? goal : null,
        reached: goal > 0 ? [...days.values()].filter(d => d.protein + 1e-9 >= goal).length : null })
      continue
    }
    const rest = [...days].filter(([date]) => !hits.has(date)).map(([, sum]) => sum)
    // Ordre 1619: kulhydrat og fedt på de samme dage, med 1615s 10 %-regel (delt hjælper).
    const macros = makroDageModPlan({ planDays: entry.planDays, meals: entry.meals, dates: new Set(planDates) })
    const macro = key => { const m = [...macros[key]].filter(([date]) => planDates.includes(date)).map(([, hit]) => hit)
      return m.length ? { logged: m.length, reached: m.filter(Boolean).length } : null }
    result.set(athlete.id, { logged: days.size, proteinGoal: goal > 0 ? goal : null,
      reached: goal > 0 ? rest.filter(d => d.protein + 1e-9 >= goal).length : null, profileLogged: rest.length,
      plan: { logged: planDates.length, reached: planDates.filter(date => hits.get(date)).length,
        ...(macro('carb') && { carb: macro('carb') }), ...(macro('fat') && { fat: macro('fat') }) } })
  }
  return result
}

// Ordre 3359: kun en færdig læsning for i dag og hele rosteren; ellers vises intet om ikke lavet.
function skippedSource(s, data) {
  return data.rosterReady && s?.state === 'ready' && s.day === data.day && Array.isArray(s.rows) && Array.isArray(s.ids) &&
    data.athletes.every(a => s.ids.includes(a.id)) ? s : null
}

function training(data, athlete) {
  const unknown = { start: null, planned: null, completed: null, antagnePas: 0, ikkeLavetPas: 0, rpe: null, rpeCount: 0 }
  const weeks = data.plans[athlete.id]
  if (!data.calendarReady || hasUndatedPlannedWeek(weeks)) return unknown
  const active = weeks.filter(w => civil(w.start_date) && w.start_date <= data.day &&
    ordinal(data.day) < ordinal(w.start_date) + 7)
  if (active.length !== 1) return unknown
  const week = active[0], planned = week.session_count
  // Ordre 2725: en atlet på ferie (slutdato i dag eller senere) har ikke tabt ugen; rapporten viser ferie i stedet for "0 af N".
  const until = athlete.status === 'ferie' && civil(athlete.vacation_until) && athlete.vacation_until >= data.day ? athlete.vacation_until : null
  const result = { ...unknown, start: week.start_date, ...(until !== null && { holidayUntil: until }),
    planned: until === null && Number.isSafeInteger(planned) && planned >= 0 ? planned : null }
  if (!data.logs.complete || until !== null) return result
  const rows = data.logs.rows.filter(r => r.athlete_id === athlete.id && r.skipped !== true &&
    activityDay(r.logged_at) >= week.start_date && activityDay(r.logged_at) <= data.day)
  const sessionId = row => row.exercises?.sessions?.id
  // A set is evidence of a logged session, not proof all prescribed sets finished.
  if (rows.some(row => !id(sessionId(row)))) return result
  result.completed = new Set(rows.map(sessionId)).size
  // Ordre 3321: pas hvor alle ikke-sprungne sæt er "Pas lavet" er antagne; et blandet pas tæller som logget.
  const bySession = new Map()
  for (const row of rows) bySession.set(sessionId(row), (bySession.get(sessionId(row)) ?? true) && erAntagetSaet(row))
  result.antagnePas = [...bySession.values()].filter(Boolean).length
  // Ordre 3359: pas atleten har meldt "ikke lavet" (egen læsning, skipped=true) og som ikke har et eneste loggede sæt.
  const skipped = data.skipped
  if (skipped) {
    const lavet = new Set(rows.map(sessionId)), ikkeLavet = new Set()
    for (const row of skipped.rows) {
      const sid = row?.exercises?.sessions?.id
      if (row.athlete_id === athlete.id && id(sid) && civil(activityDay(row.logged_at)) &&
        activityDay(row.logged_at) >= week.start_date && activityDay(row.logged_at) <= data.day && !lavet.has(sid)) ikkeLavet.add(sid)
    }
    result.ikkeLavetPas = ikkeLavet.size
  }
  const latest = rows.slice().sort((a, b) => Date.parse(b.logged_at) - Date.parse(a.logged_at))[0]
  if (!latest) return result
  const values = rows.filter(row => sessionId(row) === sessionId(latest))
    .filter(row => !erAntagetSaet(row)).map(row => parseInputNumber(row.rpe_actual)).filter(value => value !== null && value <= 10)
  result.rpeCount = values.length
  result.rpe = values.length ? values.reduce((n, value) => n + value, 0) / values.length : null
  return result
}

// Uses only the existing, owner/day/roster-scoped state. Never reads athleteLogs
// from an open profile, whose receipt does not cover the coach roster.
export function weeklyReportModel(props = {}, today = new Date()) {
  const data = adaptCoachState(props, today), nutrition = nutritionDays(props, data)
  data.skipped = skippedSource(props.coachActionsStatus?.skipped, data)
  return { day: data.day, ready: data.rosterReady,
    rows: data.athletes.map(athlete => ({ athlete, training: training(data, athlete),
      nutrition: nutrition.get(athlete.id) ?? null })) }
}

// Presentation only: retain the full model for the existing athlete workspace.
export const hasWeeklyReportData = ({ training: t, nutrition: n }) =>
  t.start !== null || t.completed !== null || t.planned !== null || t.rpe !== null || n !== null
