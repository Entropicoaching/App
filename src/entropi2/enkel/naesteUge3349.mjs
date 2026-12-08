// Ordre 3349: "Se ugen" på Hjem lægger signalet (uge-id) til Program (ordre 2909). Fuld Program læser det i ProgramTab.jsx;
// enkel Program læser det her og viser næste uges pas. Signalet fjernes, når det er brugt, så "Ret" senere åbner det rigtige pas.
import { calendarDay, addCalendarDays } from '../../calendarDate.js'
import { danskDatoTekst } from '../../danskDato.js'

export const SE_UGEN_SIGNAL = 'entropi-se-ugen-2909'
const sessionLager = () => { try { return globalThis.sessionStorage ?? null } catch { return null } }

// Uden at fjerne: næste uge, hvis signalet peger på en anden uge end den aktive (ellers null).
export function naesteUgeFraSignal(allWeeks, currentWeek, storage = sessionLager()) {
  try {
    const id = storage?.getItem(SE_UGEN_SIGNAL) ?? null
    if (id === null || !Array.isArray(allWeeks)) return null
    const uge = allWeeks.find(w => w && String(w.id) === id)
    return uge && String(uge.id) !== String(currentWeek?.id) ? uge : null
  } catch { return null }
}

export function brugSignal(storage = sessionLager()) {
  try { storage?.removeItem(SE_UGEN_SIGNAL) } catch { /* signalet bliver liggende, som før */ }
}

// "7. dec 2026 til 13. dec 2026"; tom tekst uden startdato.
export function ugeDatoer(week) {
  const start = week?.start_date ? calendarDay(week.start_date) : null
  if (!start) return ''
  return `${danskDatoTekst(start)} til ${danskDatoTekst(addCalendarDays(start, 6))}`
}
