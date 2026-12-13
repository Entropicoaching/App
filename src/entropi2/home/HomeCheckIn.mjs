import * as React from 'react'
const { createElement: h, useState } = React
// Ordre 2949: de syntetiske prøve-React'er har kun useState; uden effekt sker intet nyt forsøg der.
const useEffect = React.useEffect ?? (() => {})
const useRef = React.useRef ?? (value => ({ current: value }))
import { homeCheckInScope } from './homeCheckInModel.mjs'
import { draftKey, loadDraft } from '../checkin/weeklyDraft.mjs'
import WeeklyCheckIn from '../checkin/WeeklyCheckIn.mjs'
import { loadSendStatus, sendOgHusk, sentDate } from '../checkin/weeklySend.mjs'
import { friendlyReminders } from '../paamindelser/reminderRules.mjs'
import { checkinForslag } from './checkinAabnerSelv.mjs'
import { readHomeReadiness } from './homeTrackingRead.mjs'
import { homeStyles as s } from './homeStyles.mjs'

export const MERE_GRUPPE = 'mere-i-dag-aaben'
const appClient = async () => (await import('../../supabase.js')).supabase

export default function HomeCheckIn(props = {}) {
  const scope = homeCheckInScope(props)
  if (!scope) return null
  return h(ScopedCheckIn, { key: scope.key, ...scope, athleteId: props.athleteId, storage: props.storage,
    sendEnabled: props.sendEnabled === true, client: props.client, readReadiness: props.readHomeReadiness })
}

// Ordre 2949: Send skriver til weekly_checkin_v1. Status står som varig linje i kortets overskrift (Hjem viser ingen toast).
// "pending" på telefonen betyder, at sidste Send ikke nåede frem; så sendes den gemte kladde igen, når Hjem åbner.
function ScopedCheckIn({ today, weekStart, minuteOfDay, athleteId, storage, sendEnabled, client, readReadiness }) {
  const [sendStatus, setSendStatus] = useState(() => sendEnabled ? loadSendStatus(athleteId, weekStart, storage) : null)
  const send = async (draft, { onlyIfPending = false } = {}) => {
    try {
      const result = await sendOgHusk({ client: async () => client ?? appClient(), athleteId, weekStart, draft, storage, onlyIfPending })
      setSendStatus(loadSendStatus(athleteId, weekStart, storage))
      return result
    } finally { egen() }
  }
  // Kun det, der ventede, da Hjem åbnede; en fejl lige nu prøves først igen ved næste åbning.
  // Ordre 3633: også et fejlet gensend af en uge, der står som sendt (resend).
  const [retryOnOpen] = useState(() => sendStatus?.state === 'pending' || sendStatus?.resend === true)
  const retried = useRef(false)
  useEffect(() => {
    if (!retryOnOpen || retried.current) return
    retried.current = true
    // Ordre 3198: kladden læses først, når genforsøget er i tur i køen, og kun hvis intet andet Send er nået frem.
    const latest = () => { const saved = loadDraft(draftKey(athleteId, weekStart), storage); return saved.status === 'saved' ? saved.draft : null }
    void send(latest, { onlyIfPending: true }).catch(() => {})
  }, [retryOnOpen])
  // Ordre 4156: et Send, der fejlede uden net, sendes, når nettet kommer, ikke først ved næste åbning.
  useEffect(() => {
    if (!sendEnabled || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return
    const latest = () => { const saved = loadDraft(draftKey(athleteId, weekStart), storage); return saved.status === 'saved' ? saved.draft : null }
    const online = () => { void send(latest, { onlyIfPending: true }).catch(() => {}) }
    window.addEventListener('online', online)
    return () => window.removeEventListener('online', online)
  }, [sendEnabled, athleteId, weekStart, storage])
  const [open, setOpen] = useState(false)
  // Ordre 3105 (Marc 6. dec.): når kortet åbnes, læses ugens dagsform én gang med Hjems egen læsning, og søvnens
  // snit står som forslag, så længe ugens kladde er tom. Uden dagsform, eller hvis læsningen fejler, er feltet som før.
  const [dagsform, setDagsform] = useState(null)
  useEffect(() => {
    if (!open || !sendEnabled || dagsform !== null) return
    let active = true
    const read = readReadiness ?? readHomeReadiness
    Promise.resolve().then(() => read({ athleteId, today, ...(client ? { client } : {}) }))
      .then(value => value ?? { status: 'error' }, () => ({ status: 'error' }))
      .then(value => { if (active) setDagsform(value) })
    return () => { active = false }
  }, [open, dagsform])
  const soevn = dagsform ? checkinForslag({ readiness: dagsform, weekStart }).draft.sleep : undefined
  const [snapshot, setSnapshot] = useState(() => ({ ...loadDraft(draftKey(athleteId, weekStart), storage), storage }))
  // Ordre 3606: formen er monteret fra Hjems start, også lukket. Har kortet, der åbner selv, gemt eller sendt imens,
  // læses ugens kladde igen ved åbning; ellers sender et tryk her den gamle, tomme kladde oven på coachens række.
  // Formens egne Gem, Send og Slet opdaterer det kendte stempel, så kun ændringer andetsteds giver ny montering,
  // og atletens ugemte rettelser og kvittering står.
  const stempel = () => JSON.stringify([loadDraft(draftKey(athleteId, weekStart), storage),
    sendEnabled ? loadSendStatus(athleteId, weekStart, storage) : null])
  const [kendt] = useState(() => ({ stempel: stempel() }))
  const [formNoegle, setFormNoegle] = useState(0)
  const egen = () => { kendt.stempel = stempel() }
  if (snapshot.storage !== storage) {
    setSnapshot({ ...loadDraft(draftKey(athleteId, weekStart), storage), storage })
    return null
  }
  const reminder = friendlyReminders({ enabled: true, today, minuteOfDay,
    localCheckin: { complete: true, status: snapshot.status, weekStart } })[0]
  const localStatus = sendStatus?.state === 'sent' ? `Sendt til din coach ${sentDate(sendStatus.at)}`
    : sendStatus?.state === 'pending' ? 'Ikke sendt endnu'
    : snapshot.status === 'saved' ? 'Lokal kladde gemt'
    : snapshot.status === 'unavailable' ? 'Lokal status ukendt' : null
  // Ordre 2911: kun én af check-in og ugens plan er åben ad gangen (samme name), og formen lukker sig efter Gem kladde.
  return h('details', { style: s.card, 'data-home-checkin': '', name: MERE_GRUPPE, open: open ? true : undefined, onToggle: event => {
    setOpen(event.currentTarget.open)
    if (event.currentTarget.open) { const nu = stempel(); if (nu !== kendt.stempel) { kendt.stempel = nu; setFormNoegle(formNoegle + 1) } }
    setSnapshot({ ...loadDraft(draftKey(athleteId, weekStart), storage), storage })
    // Ordre 2974: kortet, der åbner selv, kan have sendt imens; status læses igen fra telefonen.
    if (sendEnabled) setSendStatus(loadSendStatus(athleteId, weekStart, storage))
  } },
  h('summary', { style: { ...s.text, cursor: 'pointer', minHeight: 48 }, 'data-home-reminder': !open && reminder ? '' : undefined },
    !open && localStatus ? `Ugentligt check-in · ${localStatus}`
      : !open && reminder ? `${reminder.title} Åbn check-in` : 'Ugentligt check-in'),
  h(WeeklyCheckIn, { key: formNoegle, enabled: true, athleteId, weekStart, storage, showHeading: false, onSaved: () => {
    egen()
    setOpen(false)
    setSnapshot({ ...loadDraft(draftKey(athleteId, weekStart), storage), storage })
  },
    ...(soevn ? { prefill: { draft: { sleep: soevn } } } : {}),
    onCleared: () => { if (sendEnabled) setSendStatus(loadSendStatus(athleteId, weekStart, storage)); egen() },
    ...(sendEnabled ? { send, sendStatus } : {}) }))
}
