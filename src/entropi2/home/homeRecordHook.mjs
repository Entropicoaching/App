import { useEffect, useMemo, useState } from 'react'
import { calendarDay } from '../../calendarDate.js'
import { homeRecordSnapshot } from './homeRecord.mjs'
import { readHomeRecordHistory } from './homeRecordRead.mjs'

const clock = () => new Date()
const DAGE_3 = 3 * 86400000

// Ordre 3336: fælles for fuld Hjem og Enkel visning. Kun atletens egne logs (readHomeRecordHistory filtrerer på athlete_id), kun læsning.
// Returnerer null, når visningen ikke er atletens egen; ellers snapshot, som recordFor() tager stilling til.
export function useHomeRecordSnapshot(props) {
  const { enabled = false } = props
  const [recordHistory, setRecordHistory] = useState(null)
  const ownRecords = enabled === true && !props.sessionReadOnly && !props.readOnly && !!props.athlete?.id &&
    !props.programError && props.offlineSnapshotAt == null && !!props.currentWeek &&
    Array.isArray(props.allWeeks) && Array.isArray(props.exerciseLogs) &&
    typeof props.onLogSet === 'function' && typeof props.setLogInputs === 'function'
  const recordId = ownRecords ? props.athlete.id : null
  const recordDay = ownRecords ? calendarDay(props.now ?? (props.getNow ?? clock)()) : null
  const recordRead = ownRecords ? props.readHomeRecordHistory ?? readHomeRecordHistory : readHomeRecordHistory
  const recordLogs = ownRecords ? props.exerciseLogs : null
  const recordWeek = ownRecords ? props.currentWeek : null
  const recordWeekId = recordWeek?.id ?? null
  // homeRecordSnapshot overlays the current week's confirmed local logs on the
  // loaded history, including edits and undo. Refetch only on scope/day changes;
  // fresh logs and equivalent prescription objects must not reload all history.
  useEffect(() => {
    if (!recordId || !recordDay) return
    let active = true
    Promise.resolve().then(() => active ? recordRead({ athleteId: recordId }) : null).then(
      history => { if (active) setRecordHistory({ history, athleteId: recordId, reader: recordRead }) },
      () => { if (active) setRecordHistory({ history: { status: 'error' }, athleteId: recordId, reader: recordRead }) })
    return () => { active = false }
  }, [recordId, recordDay, recordRead, recordWeekId])
  const recordProps = ownRecords ? props : {}
  const recordNow = ownRecords ? props.now ?? (props.getNow ?? clock)() : null
  return useMemo(() => ownRecords && recordHistory?.athleteId === recordId && recordHistory?.reader === recordRead
    ? homeRecordSnapshot({ enabled: true, athlete: { id: recordId }, currentWeek: recordWeek,
      allWeeks: recordProps.allWeeks, exerciseLogs: recordLogs, pendingSyncKeys: recordProps.pendingSyncKeys, parkedSets: recordProps.parkedSets,
      exerciseLogsError: recordProps.exerciseLogsError, exerciseLogsLoading: recordProps.exerciseLogsLoading,
      fremgangError: recordProps.fremgangError, fremgangLoading: recordProps.fremgangLoading }, recordHistory.history, recordNow) : null,
  // Data/day changes select the record. Clock ticks only expire the snapshot below.
  [ownRecords, recordHistory, recordId, recordRead, recordDay, recordWeek, recordLogs, recordProps.allWeeks,
    recordProps.pendingSyncKeys, recordProps.parkedSets, recordProps.exerciseLogsError, recordProps.exerciseLogsLoading, recordProps.fremgangError, recordProps.fremgangLoading])
}

// Rekorden vises i 3 dage; udløbet tjekkes mod uret ved hver visning.
export function recordFor(snapshot, now) {
  const at = new Date(now).getTime()
  return snapshot && at < snapshot.expiresAt && at >= snapshot.expiresAt - DAGE_3 ? snapshot.record : null
}
