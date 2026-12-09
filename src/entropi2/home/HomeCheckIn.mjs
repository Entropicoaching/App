import * as React from 'react'
const { createElement: h, useState } = React
// Ordre 2949: de syntetiske prøve-React'er har kun useState; uden effekt sker intet nyt forsøg der.
const useEffect = React.useEffect ?? (() => {})
const useRef = React.useRef ?? (value => ({ current: value }))
import { addCalendarDays } from '../../calendarDate.js'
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
    const result = await sendOgHusk({ client: async () => client ?? appClient(), athleteId, weekStart, draft, storage, onlyIfPending })
    setSendStatus(loadSendStatus(athleteId, weekStart, storage))
    return result
  }
  // Kun det, der ventede, da Hjem åbnede; en fejl lige nu prøves først igen ved næste åbning.
  const [retryOnOpen] = useState(() => sendStatus?.state === 'pending')
  // Ordre 3519: et Send, der fejlede sidst i ugen, prøves også igen, når Hjem først åbner i den nye uge; ellers når ugen aldrig coachen.
  const forrigeUge = addCalendarDays(weekStart, -7)
  const [retryForrige] = useState(() => sendEnabled && loadSendStatus(athleteId, forrigeUge, storage)?.state === 'pending')
  const retried = useRef(false)
  useEffect(() => {
    if ((!retryOnOpen && !retryForrige) || retried.current) return
    retried.current = true
    // Ordre 3198: kladden læses først, når genforsøget er i tur i køen, og kun hvis intet andet Send er nået frem.
    const latest = week => () => { const saved = loadDraft(draftKey(athleteId, week), storage); return saved.status === 'saved' ? saved.draft : null }
    if (retryOnOpen) void send(latest(weekStart), { onlyIfPending: true }).catch(() => {})
    if (retryForrige) void sendOgHusk({ client: async () => client ?? appClient(), athleteId, weekStart: forrigeUge,
      draft: latest(forrigeUge), storage, onlyIfPending: true }).catch(() => {})
  }, [retryOnOpen, retryForrige])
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
    setSnapshot({ ...loadDraft(draftKey(athleteId, weekStart), storage), storage })
    // Ordre 2974: kortet, der åbner selv, kan have sendt imens; status læses igen fra telefonen.
    if (sendEnabled) setSendStatus(loadSendStatus(athleteId, weekStart, storage))
  } },
  h('summary', { style: { ...s.text, cursor: 'pointer', minHeight: 48 }, 'data-home-reminder': !open && reminder ? '' : undefined },
    !open && localStatus ? `Ugentligt check-in · ${localStatus}`
      : !open && reminder ? `${reminder.title} Åbn check-in` : 'Ugentligt check-in'),
  h(WeeklyCheckIn, { enabled: true, athleteId, weekStart, storage, showHeading: false, onSaved: () => {
    setOpen(false)
    setSnapshot({ ...loadDraft(draftKey(athleteId, weekStart), storage), storage })
  },
    ...(soevn ? { prefill: { draft: { sleep: soevn } } } : {}),
    ...(sendEnabled ? { send, sendStatus, onCleared: () => setSendStatus(loadSendStatus(athleteId, weekStart, storage)) } : {}) }))
}
