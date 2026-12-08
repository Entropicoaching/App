// Ordre 3005 (Marc 6. dec.: feedback efter ugens sidste træning): er den aktuelle uge færdig, åbner Program næste uge.
// Færdig = i dag er ugens sidste dag (søndag), eller alle ugens træninger er logget. Ellers som i ordre 2483.
import { calendarDay } from '../calendarDate.js'

// Ordre 3179: dagens indeks (mandag 0, søndag 6) efter dansk kalenderdag, ikke enhedens tidszone.
export function danskUgedag(now = new Date()) {
  const dag = calendarDay(now)
  return dag ? (new Date(dag + 'T00:00:00Z').getUTCDay() + 6) % 7 : (new Date(now).getDay() + 6) % 7
}

const raekkefoelge = (a, b) => (a.session_order ?? a.weekday ?? 99) - (b.session_order ?? b.weekday ?? 99)

export function vaelgAutoAabning({ weeks, aktuelNr, iDag, erLogget }) {
  const uge = (weeks || []).find(w => w.start_date && w.week_number === aktuelNr)
  if (!uge) return null
  const naeste = (weeks || []).filter(w => w.week_number > uge.week_number).sort((a, b) => a.week_number - b.week_number)[0]
  const sessions = uge.sessions || []
  const faerdig = iDag === 6 || (sessions.length > 0 && sessions.every(erLogget))
  if (naeste && faerdig) {
    const foerste = [...(naeste.sessions || [])].sort(raekkefoelge)[0]
    return { week: naeste, session: foerste || null }
  }
  return { week: uge, session: sessions.find(x => x.weekday === iDag) || null }
}
