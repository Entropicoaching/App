// Ordre 2974: den lette del, som Hjem altid har med. Kortet (HomeCheckinAabner) hentes først, når ugen giver grund til det.
import { addCalendarDays } from '../../calendarDate.js'
import { weekSessions } from '../session/weekSessions.mjs'

// Programugen, der indeholder i dag, og om alle dens planlagte pas er adresseret (klaret eller sprunget).
// null, når ugen ikke kan afgøres sikkert; så vises intet nyt.
export function programUge(props = {}) {
  if (props.enabled !== true || props.onHoliday || props.programLoading || props.programError ||
      props.offlineSnapshotAt != null || !Array.isArray(props.allWeeks) || !Array.isArray(props.exerciseLogs)) return null
  const today = weekSessions({ now: props.now }).today
  if (!today) return null
  const weeks = props.allWeeks.filter(w => typeof w?.start_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(w.start_date) &&
    w.start_date <= today && today < addCalendarDays(w.start_date, 7))
  if (weeks.length !== 1 || weeks[0].id == null) return null
  // Ordre 3667 (Marc 8. dec.): check-in lukker søndag kl. 24. Starter programugen ikke mandag, åbner den ikke igen
  // under næste kalenderuges nøgle; søndagen er sidste dag.
  const start = weeks[0].start_date
  const soendag = addCalendarDays(start, 6 - (new Date(`${start}T00:00:00Z`).getUTCDay() + 6) % 7)
  if (today > soendag) return null
  const result = weekSessions({ week: weeks[0], exerciseLogs: props.exerciseLogs, athleteId: props.athleteId, now: props.now,
    pendingSyncKeys: props.pendingSyncKeys, parkedSets: props.parkedSets })
  if (result.dataMissing || !result.sessions.length || result.sessions.some(s => s.dataMissing || !(s.planned > 0))) return null
  const addressed = result.sessions.filter(s => s.done === s.planned).length
  const confirmed = result.sessions.filter(s => s.done === s.planned && s.confirmed > 0).length
  return { weekId: weeks[0].id, start: result.start, end: result.end, lukker: soendag, today,
    total: result.sessions.length, addressed, confirmed, allDone: addressed === result.sessions.length }
}

// Hvad Hjem viser: 'aaben' (formen åbner selv), 'linje' ("Ugens check-in mangler") eller null.
// sendt: true/false fra telefon og server; null betyder ukendt (læsning fejlede eller venter), og så vises intet.
export function checkinVisning({ uge, sendt, lukket }) {
  if (!uge || sendt !== false) return null
  if (uge.allDone) return lukket ? 'linje' : 'aaben'
  return uge.today === (uge.lukker ?? uge.end) ? 'linje' : null
}

// Grund til at hente kortet: ugen er klaret, eller det er programugens sidste dag med manglende pas.
export const checkinKanVises = props => checkinVisning({ uge: programUge({ ...props, enabled: true, athleteId: props.athlete?.id,
  now: typeof props.getNow === 'function' ? props.getNow() : props.now ?? new Date() }), sendt: false, lukket: false }) !== null
