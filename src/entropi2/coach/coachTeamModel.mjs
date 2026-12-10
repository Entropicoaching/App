import { addCalendarDays } from '../../calendarDate.js'
import { activityDay } from '../../dashboard/coachInactive.mjs'
import { isDay } from '../tracking/visning/trackingContract.mjs'
import { coachTrackingModel } from './coachTrackingModel.mjs'
import { weeklyReportModel } from './weeklyReportModel.mjs'

const token = value => typeof value === 'string' && value.length > 0
  && value.length <= 120 && value === value.trim()
const ids = values => Array.isArray(values) && values.length <= 10000
  && Array.from(values).every(token) && new Set(values).size === values.length
const sameIds = (a, b) => ids(a) && ids(b) && a.length === b.length
  && a.every(id => b.includes(id))
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0

// Only existing owner/day/roster-scoped list reads. No coachAnalysis snapshot,
// new read, private domain or inference of four complete calendar weeks.
export function coachTeamModel(options = {}) {
  if (options.enabled !== true) return null
  const { props = {}, context = {} } = options
  const day = context.day, receipt = props.readContext, owner = props.session?.user?.id
  const rosterIds = Array.isArray(props.athletes) ? props.athletes.map(a => a?.id) : null
  if (!context.rosterReady || !isDay(day) || !token(owner) || props.loading || props.loadError
    || receipt?.coachId !== owner || receipt.day !== day
    || !sameIds(receipt.athleteIds, rosterIds) || !Array.isArray(context.athletes)) return null
  const visibleIds = context.athletes.map(a => a.id)
  if (!ids(visibleIds) || visibleIds.some(id => !rosterIds.includes(id))) return null
  if (!visibleIds.length) return null
  const report = weeklyReportModel(props, day), from = addCalendarDays(day, -27)
  const athletes = context.athletes.flatMap(athlete => {
    const rows = context.logs.complete ? context.logs.rows.filter(row =>
      row.athlete_id === athlete.id && row.skipped !== true && !row._optimistic) : []
    // 2686: dage før klientens start (første planlagte uge eller første log) tæller ikke med i N.
    const loggedDays = rows.map(row => activityDay(row.logged_at)).filter(date => date && date <= day)
    const planned = context.calendarReady ? (context.plans?.[athlete.id] ?? []).map(w => w?.start_date).filter(isDay) : []
    // Ordre 3856 (Marc 10. dec., dom 3666 fund 2): en ny klient uden plan starter ved første log, så linjen vises som
    // for klienter med plan. Kun når planerne er læst, så en klient med plan ikke kortvarigt måles fra første log.
    const starts = context.calendarReady ? [...planned, ...loggedDays].sort() : []
    const begin = starts[0] && starts[0] > from && starts[0] <= day ? starts[0] : null
    const trainingDays = context.logs.complete ? new Set(loggedDays.filter(date => date >= from)).size : null
    const reportRow = report.rows.find(row => row.athlete.id === athlete.id)
    const nutritionDays = reportRow?.nutrition?.logged ?? null
    // A successful empty read is still no reason to add an empty team section.
    // Ordre 3742: en delvis aktivitetskilde (over loftet) skjuler ikke atleten; trainingDays er null og vises som ukendt.
    if (!(trainingDays > 0 || nutritionDays > 0 || (trainingDays === null && context.logs.usable))) return []
    const derived = coachTrackingModel(props, context, athlete, reportRow)
    return [{ athleteId: athlete.id, name: athlete.name,
      signalCount: derived.signals.length, trainingDays, nutritionDays,
      ...(begin && trainingDays !== null ? { trainingFrom: begin, trainingWindow: Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${begin}T00:00:00Z`)) / 86400000) + 1 } : {}) }]
  })
  athletes.sort((a, b) => b.signalCount - a.signalCount || compare(a.athleteId, b.athleteId))
  return athletes.length ? { asOf: day, trainingFrom: from,
    nutritionFrom: addCalendarDays(day, -6), athletes } : null
}
