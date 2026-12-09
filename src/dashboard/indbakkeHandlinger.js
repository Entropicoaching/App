import { formatMessageTime } from '../messageTime.js'
import { danskFejl } from '../danskFejl.js'

// ORDRE 377: flyttet uændret fra src/Dashboard.jsx (se docs/DASHBOARD-KORT.md).
// Coach Briefing og beskeder: "Set" på et punkt, automatiseringsfejl,
// træningssignaler (set/udsæt), læst-markering, send, fastgør og tidstekst.
// Handler-fabrik: Dashboard kalder den i hvert render.
import { coachBriefingPointKey, coachBriefingSeenErrorMessage } from '../coachBriefingSeen'
import { supabase } from '../supabase'
import { RESOLVE_AUTOMATION_ALERT_RPC, automationAlertResolveErrorMessage } from '../automationAlerts'
import { trainingSignalFingerprint } from '../coachInboxState'
import { sendOnce } from '../sendOnce.mjs'

// Ordre 3593 (samme mønster som 3560): coachens besked får sit id i klienten før første forsøg. Fabrikken bygges
// hvert render, så id'erne ligger her. Samme atlet, spor og tekst bruger samme id ved genforsøg, og 23505 på
// id'et betyder, at første forsøg landede, så det tæller som sendt.
const ventendeCoachIds = new Map()
const coachIdLandet = error => error?.code === '23505'
  && /messages_pkey|\(id\)/.test(`${error?.message ?? ''} ${error?.details ?? ''}`)

export function lavIndbakkeHandlinger({
  athletes, coachMsgTrack, fetchLatestMessages, fetchMessages, messageInput, messageThreadAthleteRef,
  selectedAthlete, sendingMessage, session, setAutomationAlertActionError, setAutomationAlerts, setAutomationAlertUpdatingId,
  setCoachBriefingSeen, setCoachBriefingSeenSavingKey, setMessageInput, setMessages, setMessageSendError, setSendingMessage,
  setTrainingSignals, setTrainingSignalUpdatingKey, showFlash,
}) {
  // "Set" på et punkt under "Kræver dit blik" (ORDRE 325): dæmper punktet i
  // appen OG lader n8n's Coach Briefing-mail se at Marc allerede har set det
  // (entropi_coach_briefing_v1's nye seen_at, se coach-briefing-seen-v1.sql).
  // Samme "aldrig stille"-princip som handleAutomationAlert: findes tabellen
  // ikke endnu, fejler trykket synligt ved punktet, punktet bliver ikke dæmpet.
  async function handleCoachBriefingSeen(item) {
    const pointKey = coachBriefingPointKey(item)
    if (!pointKey) return
    setCoachBriefingSeenSavingKey(pointKey)
    const now = new Date().toISOString()
    const { error } = await supabase.from('coach_briefing_seen').upsert({
      coach_id: session.user.id,
      point_key: pointKey,
      seen_at: now,
    }, { onConflict: 'coach_id,point_key' })
    setCoachBriefingSeenSavingKey(null)
    if (error) {
      showFlash(coachBriefingSeenErrorMessage(error), 'error')
      return
    }
    setCoachBriefingSeen(current => ({ ...current, [pointKey]: now }))
    showFlash('Markeret som set', 'success')
  }

  // "Markeret som set" går via RPC'en resolve_automation_alert_v1 (SQL-filen
  // under supabase/sql/ koeres foerst efter Marcs ja). Findes den ikke endnu,
  // bliver rækken stående og fejlen vises ved rækken - aldrig stille.
  async function handleAutomationAlert(alert) {
    setAutomationAlertUpdatingId(alert.id)
    setAutomationAlertActionError(null)
    const { error } = await supabase.rpc(RESOLVE_AUTOMATION_ALERT_RPC, { alert_id: alert.id })
    setAutomationAlertUpdatingId(null)
    if (error) {
      const message = automationAlertResolveErrorMessage(error)
      setAutomationAlertActionError({ id: alert.id, message })
      showFlash(message, 'error')
      return
    }
    setAutomationAlerts(current => current.filter(item => item.id !== alert.id))
    showFlash('Markeret som set', 'success')
  }

  async function handleTrainingSignal(signal, mode) {
    const key = `${signal.o_athlete_id}:${signal.o_detector}`
    setTrainingSignalUpdatingKey(key)
    const now = new Date()
    const snoozedUntil = mode === 'snooze'
      ? new Date(now.getTime() + 7 * 86400000).toISOString()
      : null
    const { error } = await supabase.from('coach_signal_actions').upsert({
      coach_id: session.user.id,
      athlete_id: signal.o_athlete_id,
      detector: signal.o_detector,
      signal_fingerprint: mode === 'acknowledge' ? trainingSignalFingerprint(signal) : null,
      acknowledged_at: mode === 'acknowledge' ? now.toISOString() : null,
      snoozed_until: snoozedUntil,
      updated_at: now.toISOString(),
    }, { onConflict: 'coach_id,athlete_id,detector' })
    setTrainingSignalUpdatingKey(null)
    if (error) {
      showFlash(danskFejl(error, 'Signalet kunne ikke opdateres'), 'error')
      return
    }
    setTrainingSignals(current => current.filter(item =>
      item.o_athlete_id !== signal.o_athlete_id || item.o_detector !== signal.o_detector))
    showFlash(mode === 'snooze' ? 'Udsat i 7 dage' : 'Markeret som set', 'success')
  }

  async function markMessagesRead(athleteId, track) {
    // Markér kun det aktive spor som læst, så det andet spors ulæst-tæller består.
    let query = supabase.from('messages').update({ read_by_coach: true })
      .eq('athlete_id', athleteId).eq('sender_role', 'athlete').eq('read_by_coach', false)
    query = track === 'teknik'
      ? query.eq('category', 'teknik')
      : query.or('category.eq.besked,category.is.null')
    const { error } = await query
    if (error) {
      await fetchLatestMessages(athletes.map(athlete => athlete.id))
      return
    }
    if (messageThreadAthleteRef.current === athleteId) {
      setMessages(prev => prev.map(message => message.athlete_id === athleteId && message.sender_role === 'athlete' &&
        (message.category || 'besked') === track ? { ...message, read_by_coach: true } : message))
    }
    await fetchLatestMessages(athletes.map(athlete => athlete.id))
  }

  // U2: sendingMessage er React-state og når ikke at skifte mellem to tryk i samme
  // øjeblik; sendOnce holder afsendelsen til én pr. atlet og spor.
  async function sendCoachMessage(options) {
    const content = messageInput.trim()
    if (!content || !selectedAthlete || sendingMessage) return
    const athleteId = selectedAthlete.id
    return sendOnce(`coach:${athleteId}:${coachMsgTrack}`, () => sendCoachMessageOnce(options, content, athleteId))
  }

  async function sendCoachMessageOnce(options, content, athleteId) {
    const confirmed = options?.confirmed === true
    setSendingMessage(true)
    setMessageSendError(null)
    try {
      const noegle = `coach:${athleteId}:${coachMsgTrack}`
      let ventende = ventendeCoachIds.get(noegle)
      if (!ventende || ventende.content !== content) {
        ventende = { content, id: globalThis.crypto?.randomUUID?.() }
        ventendeCoachIds.set(noegle, ventende)
      }
      const row = { athlete_id: athleteId, sender_role: 'coach', content, category: coachMsgTrack }
      let query = supabase.from('messages').insert(ventende.id ? { id: ventende.id, ...row } : row)
      if (confirmed) query = query.select('id,athlete_id,sender_role,content,category').single()
      let { data, error } = await query
      if (error && ventende.id && coachIdLandet(error)) ({ data, error } = { data: confirmed ? { id: ventende.id, ...row } : null, error: null })
      if (error) throw error
      if (confirmed && (!data?.id || data.athlete_id !== athleteId || data.sender_role !== 'coach' ||
          data.content !== content || data.category !== coachMsgTrack))
        throw new Error('Databasen bekræftede ikke beskeden')
      ventendeCoachIds.delete(noegle)
      if (messageThreadAthleteRef.current === athleteId) setMessageInput('')
      const refresh = Promise.all([
        fetchMessages(athleteId),
        fetchLatestMessages(athletes.map(a => a.id)),
      ])
      if (confirmed) {
        // Skrivningen er bekræftet. En læsefejl må ikke føre til dobbelt afsendelse.
        await refresh.catch(() => {})
        return true
      }
      await refresh
    } catch {
      if (messageThreadAthleteRef.current === athleteId) {
        setMessageSendError('Beskeden blev ikke sendt. Din tekst er bevaret — prøv igen.')
      }
    } finally {
      setSendingMessage(false)
    }
  }

  async function togglePin(messageId, currentPinned) {
    const { error } = await supabase.from('messages').update({ pinned: !currentPinned }).eq('id', messageId)
    if (error) { showFlash('Kunne ikke ændre fastgørelsen: ' + danskFejl(error, 'Prøv igen.'), 'error'); return }
    fetchMessages(selectedAthlete.id)
  }

  function formatMsgTime(ts) {
    return formatMessageTime(ts)
  }

  return {
    handleCoachBriefingSeen, handleAutomationAlert, handleTrainingSignal, markMessagesRead, sendCoachMessage, togglePin,
    formatMsgTime,
  }
}
