import { createElement as h, useEffect, useState } from 'react'
import WeeklyCheckIn from '../checkin/WeeklyCheckIn.mjs'
import { loadSendStatus, sendOgHusk } from '../checkin/weeklySend.mjs'
import { draftKey, loadDraft } from '../checkin/weeklyDraft.mjs'
import { homeCheckInScope } from './homeCheckInModel.mjs'
import { checkinForslag, checkinVisning, erLukket, laesUgeSendt, programUge, saetLukket } from './checkinAabnerSelv.mjs'
import { readHomeReadiness } from './homeTrackingRead.mjs'
import { nutritionTodayModel } from './nutritionTodayModel.mjs'
import { homeStyles as s } from './homeStyles.mjs'
import { readDaily } from '../u7/dayData.mjs'
import { u7Enabled } from '../u7/flag.mjs'

const appClient = async () => (await import('../../supabase.js')).supabase

// Ordre 2974 (Marc 6. dec.): når ugens sidste planlagte pas er klaret eller sprunget over, åbner ugens check-in
// selv øverst på Hjem, forudfyldt med det appen ved. Lukker atleten det, står "Ugens check-in mangler" som én
// rolig linje, til det er sendt eller ugen er slut; samme linje på programugens sidste dag, hvis pas mangler.
// Varigt signal på Hjem (ingen toast); intet nyt vises, før serveren har sagt, at ugen ikke er sendt.
export default function HomeCheckinAabner(props = {}) {
  const now = typeof props.getNow === 'function' ? props.getNow() : props.now ?? new Date()
  const scope = homeCheckInScope({ enabled: true, athleteId: props.athlete?.id, now, onHoliday: props.onHoliday, allWeeks: props.allWeeks })
  if (!scope) return null
  // Ny programuge (ordre 3856; uden programuge kalenderuge) giver nyt kort uden gammel tilstand.
  return h(UgensCheckin, { key: scope.key, ...props, now, today: scope.today, weekStart: scope.weekStart })
}

function UgensCheckin(props) {
  const { weekStart, storage } = props
  const athleteId = props.athlete.id
  const uge = programUge({ ...props, enabled: true, athleteId })
  const [lukket, setLukket] = useState(() => erLukket(athleteId, weekStart, storage))
  const [aaben, setAaben] = useState(false)
  const [kvittering, setKvittering] = useState(false)
  const [server, setServer] = useState(null)
  const [dagsform, setDagsform] = useState(null)
  // Ordre 3632: formen monteres én gang. Gemmer eller sender atleten under Mere imens, læses ugens kladde igen, når
  // atleten rører kortet. Formens egne Gem, Send og Slet opdaterer det kendte stempel, så kun ændringer andetsteds
  // giver ny montering, og atletens ugemte rettelser og kvittering står.
  const stempel = () => JSON.stringify([loadDraft(draftKey(athleteId, weekStart), storage), loadSendStatus(athleteId, weekStart, storage)])
  const [kendt] = useState(() => ({ stempel: stempel(), sender: false }))
  const [formNoegle, setFormNoegle] = useState(0)
  const egen = () => { kendt.stempel = stempel() }
  const tjek = () => {
    if (kendt.sender) return
    const nu = stempel()
    if (nu !== kendt.stempel) { kendt.stempel = nu; setFormNoegle(formNoegle + 1) }
  }
  const client = async () => props.checkinClient ?? props.u5Client ?? appClient()
  const lokaltSendt = loadSendStatus(athleteId, weekStart, storage)?.state === 'sent'
  const kandidat = !lokaltSendt && checkinVisning({ uge, sendt: false, lukket }) !== null
  useEffect(() => {
    if (!kandidat || server !== null) return
    let active = true
    client().then(resolved => laesUgeSendt({ client: resolved, athleteId, weekStart }), () => 'fejl')
      .then(value => { if (active) setServer(value) })
    return () => { active = false }
  }, [kandidat, server])
  const sendt = lokaltSendt || server === 'sendt' ? true : server === 'ikke-sendt' ? false : null
  const visning = checkinVisning({ uge, sendt, lukket })
  const formVises = visning === 'aaben' || (visning === 'linje' && aaben)
  useEffect(() => {
    if (!formVises || dagsform !== null) return
    let active = true
    const read = props.readHomeReadiness ?? readHomeReadiness
    const readiness = Promise.resolve().then(() => read({ athleteId, today: props.today, ...(props.checkinClient ? { client: props.checkinClient } : {}) }))
      .then(value => value ?? { status: 'error' }, () => ({ status: 'error' }))
    // Ordre 2991: ugens smerte fra dagsformen (tracking_daily_v1). Fejler læsningen, foreslås smerte bare ikke.
    const daily = !u7Enabled('dayData', props.u7DayData) ? Promise.resolve(null)
      : client().then(resolved => readDaily({ client: resolved, athleteId, from: weekStart, to: props.today }))
        .then(result => result?.state === 'ready' ? result.rows : null, () => null)
    Promise.all([readiness, daily]).then(([value, rows]) => { if (active) setDagsform({ ...value, dailyRows: rows }) })
    return () => { active = false }
  }, [formVises, dagsform])
  const luk = () => {
    saetLukket(athleteId, weekStart, storage)
    setLukket(true)
    setAaben(false)
  }
  if (kvittering) return h('section', { style: s.card, 'aria-label': 'Ugens check-in', 'data-checkin-kvittering': '' },
    h('p', { role: 'status', style: { ...s.text, color: '#edeae2', margin: 0 } }, 'Sendt til coach'),
    h('button', { type: 'button', style: s.secondary, onClick: () => setKvittering(false) }, 'Luk'))
  if (visning === 'linje' && !aaben) return h('button', { type: 'button', style: { ...s.secondary, marginTop: 0, marginBottom: 20, textAlign: 'left' },
    'data-checkin-mangler': '', onClick: () => setAaben(true) }, 'Ugens check-in mangler')
  // Formen venter på dagsformen (eller dens fejl), så forslagene ikke skifter under atleten.
  if (!formVises || dagsform === null) return null
  const kost = nutritionTodayModel(props.nutritionToday, props.today)?.text
  const prefill = checkinForslag({ uge, readiness: dagsform, weekStart, kost, daily: dagsform.dailyRows })
  const send = async draft => {
    kendt.sender = true
    try {
      const result = await sendOgHusk({ client, athleteId, weekStart, draft, storage })
      if (result.state === 'sent') setKvittering(true)
      return result
    } finally { kendt.sender = false; egen() }
  }
  return h('section', { style: s.card, 'aria-label': 'Ugens check-in', 'data-checkin-aabner-selv': '', onPointerDownCapture: tjek, onFocusCapture: tjek },
    h('p', { style: s.eyebrow }, 'Ugens check-in'),
    h('h2', { style: s.heading }, uge?.allDone ? 'Ugens træning er klaret' : 'Ugen er ved at slutte'),
    h('p', { style: s.text }, 'Hvordan gik ugen? Din coach bruger svarene til at give dig feedback.'),
    h(WeeklyCheckIn, { key: formNoegle, enabled: true, athleteId, weekStart, storage, showHeading: false, send, sendStatus: null, prefill,
      onSaved: egen, onCleared: egen }),
    h('button', { type: 'button', style: s.secondary, 'data-checkin-luk': '', onClick: luk }, 'Luk'))
}
