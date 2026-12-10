import * as React from 'react'
import { ugeStatusLinje } from '../coach/CoachAtletUgeStatus2626.mjs'
import { copyProgramWeeks } from '../../dashboard/programCopy.js'
import { nextWeekStartDate } from '../../weekDates.js'
import { calendarDay, addCalendarDays } from '../../calendarDate.js'

// Ordre 3054 (Marc 20. nov.: optimér coachens workflow; 3041 fund 1): om søndagen står næste uge lige under
// check-in'et på Oversigt. Mangler den, sender ét tryk den seneste uge igen som næste uge ad Programs egen
// kopivej (copyProgramWeeks, ingen ny skrivevej). Bagefter læses Programmets uger igen, og "Ret i Program" skifter fane.
const h = React.createElement
const appClient = async () => (await import('../../supabase.js')).supabase
const mono = "'IBM Plex Mono', monospace"
const line = { fontFamily: mono, fontSize: '0.7rem', letterSpacing: '0.04em', margin: '-0.9rem 0 1.5rem', display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem 0.9rem' }
const button = { minHeight: 44, padding: '0 1rem', background: 'transparent', color: '#edeae2', border: '1px solid #c8923a', borderRadius: 4, fontSize: '0.8rem', cursor: 'pointer' }
const link = { minHeight: 44, padding: 0, background: 'none', border: 'none', color: '#c8923a', fontSize: '0.75rem', textDecoration: 'underline', cursor: 'pointer' }
const MAANEDER = ['jan.', 'feb.', 'mar.', 'apr.', 'maj', 'jun.', 'jul.', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.']
const dato = iso => `${Number(iso.slice(8, 10))}. ${MAANEDER[Number(iso.slice(5, 7)) - 1]}`
const planlagt = w => /^\d{4}-\d{2}-\d{2}/.test(w?.start_date ?? '') && (w.sessions ?? []).some(s => (s.exercises ?? []).length > 0)

// 3780 (3750 ikke rettet): efter genindlæsning lever kopifejlen ikke længere, og der findes ingen kolonne for en halv uge.
// copyProgramWeeks lægger pas og øvelser i kildens rækkefølge og stopper ved første fejl. En halv kopi er derfor ugen
// lige efter kilden (uge nr. +1, start +7 dage, samme blok og noter) med pas og øvelser som et strengt forstykke af kildens.
const sammeFelter = (a, b, felter) => felter.every(f => (a?.[f] ?? null) === (b?.[f] ?? null))
export function halvKopi(week, weeks) {
  const kilde = weeks.find(w => Number(w.week_number) === Number(week.week_number) - 1)
  if (!kilde || !/^\d{4}-\d{2}-\d{2}/.test(kilde.start_date ?? '')) return false
  if (addCalendarDays(kilde.start_date.slice(0, 10), 7) !== week.start_date.slice(0, 10)) return false
  if (!sammeFelter(week, kilde, ['block_name', 'coach_note', 'block_description'])) return false
  const pas = week.sessions ?? [], kildePas = kilde.sessions ?? []
  if (pas.length > kildePas.length) return false
  let mangler = pas.length < kildePas.length
  for (const [i, s] of pas.entries()) {
    const k = kildePas[i], ovs = s.exercises ?? [], kildeOvs = k.exercises ?? []
    if (!sammeFelter(s, k, ['title', 'session_order', 'weekday']) || ovs.length > kildeOvs.length) return false
    if (!ovs.every((e, j) => sammeFelter(e, kildeOvs[j], ['name', 'sets', 'intensity', 'note', 'exercise_order']))) return false
    // Kun det sidste kopierede pas kan mangle øvelser; et tidligere kort pas er coachens egen rettelse.
    if (ovs.length < kildeOvs.length) {
      if (i !== pas.length - 1) return false
      mangler = true
    }
  }
  return mangler
}

// Samme regel som Programs statuslinje (ugeStatusLinje): mandagen efter i dag, og om en planlagt uge dækker den.
// Knappen tilbydes kun, når kopien lander præcis på den manglende mandag (ellers ville ugen få en forkert dato).
export function naesteUgeStatus(weeks, today) {
  if (!ugeStatusLinje(weeks, today)) return null
  const T = Date.parse(`${today}T00:00:00Z`) / 86400000
  const mandag = addCalendarDays(today, (8 - new Date(T * 86400000).getUTCDay()) % 7)
  const uger = weeks.filter(planlagt).map(w => w.start_date.slice(0, 10))
  if (uger.some(start => start <= mandag && mandag <= addCalendarDays(start, 6))) {
    const slut = addCalendarDays(uger.sort().at(-1), 6)
    const daekker = weeks.filter(w => planlagt(w) && w.start_date.slice(0, 10) <= mandag && mandag <= addCalendarDays(w.start_date.slice(0, 10), 6))
    return { kind: 'sendt', mandag, delvis: daekker.some(w => halvKopi(w, weeks)), text: `Næste uge er sendt, til og med ${dato(slut)}` }
  }
  const kilde = [...weeks].sort((a, b) => Number(a.week_number) - Number(b.week_number)).at(-1)
  const kanKopiere = planlagt(kilde) && nextWeekStartDate(weeks) === mandag
  return { kind: 'mangler', mandag, kilde: kanKopiere ? kilde : null, text: `Næste uge mangler, fra ${dato(mandag)}` }
}

export function sendtTekst(week) {
  return `Uge ${week.week_number} sendt (${dato(week.start_date)} til ${dato(addCalendarDays(week.start_date, 6))})`
}

// Én uge med samme pas og øvelser, uden progression, som "Kopiér seneste uge" i Program.
export async function sendNaesteUge({ client, athleteId, weeks, kilde }) {
  const created = await copyProgramWeeks({ client, athleteId, existingWeeks: weeks, sourceWeeks: [kilde], progression: 'none' })
  return created[0]
}

// 3750 (3725 fund 4): fejler både kopien og oprydningen (programCopy.js), kan en halv uge være gemt. Genlæst ser den
// planlagt ud og ville stå som sendt, så fejlen huskes og vises i stedet. Intet slettes her; coachen retter i Program.
export function kopiFejlState(error) {
  return { kind: 'copyError', delvis: /delvis kopi/i.test(error?.message ?? '') }
}

function readState(weeks, athleteId) {
  const read = weeks?.coachRead
  if (!read) return 'ready'
  if ((athleteId != null && read.athleteId !== athleteId) || read.current?.() === false) return 'loading'
  return read.state
}

export function NaesteUgeVisning({ status, state, onSend, onRetryRead, onOpenProgram }) {
  if (state.kind === 'readError') return h('div', { role: 'alert', 'data-naeste-uge': 'fejl', style: { ...line, color: '#e0a555' } },
    'Næste uge kunne ikke læses.', h('button', { type: 'button', style: button, onClick: onRetryRead }, 'Prøv igen'))
  if ((state.kind === 'copyError' && state.delvis) || (state.kind !== 'sent' && status?.kind === 'sendt' && status.delvis)) return h('div', { role: 'alert', 'data-naeste-uge': 'delvis', style: { ...line, color: '#e0a555' } },
    'Ugen blev kun delvist sendt. Kontrollér ugen i Program, før du prøver igen.', h('button', { type: 'button', style: link, onClick: onOpenProgram }, 'Ret i Program'))
  if (state.kind === 'sent') return h('div', { role: 'status', 'data-naeste-uge': 'sendt-nu', style: { ...line, color: '#6cba6c' } },
    sendtTekst(state.week), h('button', { type: 'button', style: link, onClick: onOpenProgram }, 'Ret i Program'))
  if (!status) return null
  if (status.kind === 'sendt') return h('div', { role: 'status', 'data-naeste-uge': 'sendt', style: { ...line, color: '#b9b4a8' } }, status.text)
  const sending = state.kind === 'sending'
  return h('div', { 'data-naeste-uge': 'mangler', style: { ...line, color: '#d8b16b' } },
    h('span', { role: 'status' }, status.text),
    state.kind === 'copyError' && h('span', { role: 'alert', style: { color: '#e0a555' } }, 'Ugen blev ikke sendt.'),
    status.kilde ? h('button', { type: 'button', style: button, disabled: sending, 'aria-busy': sending, onClick: onSend },
      sending ? 'Sender …' : state.kind === 'copyError' ? 'Prøv igen' : 'Send næste uge som sidste')
      : h('button', { type: 'button', style: link, onClick: onOpenProgram }, 'Ret i Program'))
}

export default function NaesteUgeLinje({ athleteId, weeks, setActiveTab, day, client }) {
  const [state, setState] = React.useState({ kind: 'idle' })
  const read = readState(weeks, athleteId)
  if (read === 'loading') return null
  const readFailed = read === 'error' || read === 'incomplete'
  const status = readFailed || !Array.isArray(weeks) ? null : naesteUgeStatus(weeks, day ?? calendarDay())
  const onSend = async () => {
    if (state.kind === 'sending' || !status?.kilde) return
    setState({ kind: 'sending' })
    try {
      const week = await sendNaesteUge({ client: await Promise.resolve(client ?? appClient()), athleteId, weeks, kilde: status.kilde })
      setState({ kind: 'sent', week })
      weeks?.coachRead?.retry?.()
    } catch (error) {
      // Fejlede oprydningen også, viser den genlæste uge en delvis kopi; kopiFejlState holder den fra at stå som sendt.
      setState(kopiFejlState(error))
      weeks?.coachRead?.retry?.()
    }
  }
  return h(NaesteUgeVisning, {
    status, state: readFailed && state.kind !== 'sent' && !state.delvis ? { kind: 'readError' } : state, onSend,
    onRetryRead: () => weeks?.coachRead?.retry?.(), onOpenProgram: () => setActiveTab?.('program'),
  })
}
