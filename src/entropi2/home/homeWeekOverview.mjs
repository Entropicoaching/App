import { addCalendarDays } from '../../calendarDate.js'
import { weekSessions } from '../session/weekSessions.mjs'
import { weekSummary } from './weekSummary.mjs'

// Ordre 3370a: Hjems overskrift ("Uge N") bruger samme uge som linjen "Ugen: N af M pas", så de skifter samtidig mandag kl. 00.
export function weekContainingToday(allWeeks, now) {
  if (!Array.isArray(allWeeks)) return null
  const today = weekSessions({ now }).today
  if (!today) return null
  const candidates = allWeeks.filter(week => {
    const start = week?.start_date
    if (typeof start !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(start)) return false
    const end = addCalendarDays(start, 7)
    return end != null && start <= today && today < end
  })
  return candidates.length === 1 ? candidates[0] : null
}

// Select the single loaded seven-calendar-day interval containing today.
// Undated plans cannot anchor it; calendar arithmetic preserves DST boundaries.
// Keep Home's existing addressed-slot completion semantics.
export function homeWeekOverview(props = {}) {
  if (props.enabled !== true) return null
  if (props.onHoliday || props.loading || props.programLoading || props.programError || props.offlineSnapshotAt != null ||
      !Array.isArray(props.allWeeks) || !Array.isArray(props.exerciseLogs)) return null
  const week = weekContainingToday(props.allWeeks, props.now)
  if (!week) return null
  if (week.id == null || props.allWeeks.filter(other => other?.id === week.id).length !== 1) return null
  // Ordre 3687: fetchProgram låser næste uge op tidligt og henter så kun dens sæt; kalenderugen talt mod
  // dem ville vise klarede pas som ikke lavet. En ældre currentWeek ved midnat (3370a) vises stadig.
  const valgt = props.currentWeek?.id == null ? -1 : props.allWeeks.findIndex(other => other?.id === props.currentWeek.id)
  if (valgt > props.allWeeks.indexOf(week)) return null
  const plan = { enabled: true, week, athleteId: props.athlete?.id, now: props.now,
    exerciseLogs: props.exerciseLogs, pendingSyncKeys: props.pendingSyncKeys, parkedSets: props.parkedSets }
  const result = weekSessions(plan)
  if (result.dataMissing) return null
  return {
    line: week.sessions.length === 0 ? 'Ingen pas planlagt i denne uge.'
      : weekSummary({ ...props, currentWeek: week }),
    plan: week.sessions.length ? plan : null,
  }
}
