import { addCalendarDays } from '../../calendarDate.js'
import { calendarTime } from '../../athlete/kostNumbers.mjs'

// Ordre 3050 (uge 49-mål 1: "hele appen og kosten virker ende til ende for en rigtig ny klient"): ligger næste pas i en uge,
// der ikke er begyndt, siger Hjem dag og dato ved passet; i den første uge også én linje om, hvornår ugen starter.
// Fast ugedag giver passets dato (homeModel.date); ellers ugens startdato. Uge i gang, ukendt dato eller fejl: null.
const DAGE = ['Mandag', 'Tirsdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lørdag', 'Søndag']
const MDR = ['jan.', 'feb.', 'mar.', 'apr.', 'maj', 'jun.', 'jul.', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.']
const gyldig = iso => typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(iso) && calendarTime(iso) !== null && addCalendarDays(iso, 0) === iso
export const dagOgDato = iso => `${DAGE[(new Date(calendarTime(iso)).getUTCDay() + 6) % 7]} ${Number(iso.slice(8))}. ${MDR[Number(iso.slice(5, 7)) - 1]}`

export function kommendeUgeDato(model, allWeeks) {
  try {
    if (model?.kind !== 'next' || !gyldig(model.today) || !Array.isArray(allWeeks)) return null
    const week = model.target?.week
    const session = model.target?.session
    const fast = Number.isInteger(session?.weekday) && session.weekday >= 0 && session.weekday <= 6
    const start = gyldig(week?.start_date) ? week.start_date
      : fast && gyldig(model.date) ? addCalendarDays(model.date, -session.weekday) : null
    if (!start || start <= model.today) return null
    const dato = fast && gyldig(model.date) ? model.date : start
    if (dato < start || dato > addCalendarDays(start, 6)) return null
    // Første uge: ingen anden uge med pas starter før denne. Uger uden gyldig dato kan ikke afgøre det, så de tæller som tidligere.
    const foer = allWeeks.some(w => w && w !== week && w.id !== week.id && Array.isArray(w.sessions) && w.sessions.length > 0 &&
      (!gyldig(w.start_date) || w.start_date < start))
    return { dag: dagOgDato(dato), foersteUge: foer ? null : `Din første uge starter ${dagOgDato(start).toLowerCase()}${start.slice(5, 7) === '05' ? '.' : ''}` }
  } catch {
    return null
  }
}
