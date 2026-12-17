import { sporOrd } from '../../athlete/sporMaerke.mjs'
import { messageText } from '../conversation/conversationModel.mjs'
import { unreadCoachCount, unreadVideoCount, unreadCoachLabel, homeVideoAnswer, unreadAreCheckinReplies } from './ulaestBesked.mjs'
import { createElement as h, useEffect, useRef, useState } from 'react'
import { homeModel, startHomeSession } from './homeModel.mjs'
import { naesteUgeKlar } from './naesteUgeLinje.mjs'
import { kommendeUgeDato, dagOgDato } from './kommendeUgeDato.mjs'
import { homeStyles as s } from './homeStyles.mjs'
import { nutritionTodayModel } from './nutritionTodayModel.mjs'
import { homeWeekOverview, weekContainingToday } from './homeWeekOverview.mjs'
import WeekPlan from './ugeplan/WeekPlan.mjs'
import HomeOnboarding from '../onboarding/AthleteIntroduction.mjs'
import HomeCheckIn, { MERE_GRUPPE } from './HomeCheckIn.mjs'
import QuickLogs from './QuickLogs.mjs'
import { calendarDay } from '../../calendarDate.js'
import { renderStaevneHome, staevneHome } from '../../athlete/staevneHome.mjs'
import { isMeetDay } from './HomeStaevnedag.mjs'
import { readHomeReadiness, homeWeekSnapshot } from './homeTrackingRead.mjs'
import AthleteWeek from '../tracking/ugeatlet/AthleteWeek.mjs'
import { buildAthleteWeek } from '../tracking/ugeatlet/athleteWeekModel.mjs'
import { useHomeRecordSnapshot, recordFor } from './homeRecordHook.mjs'
import { formatHistoryKg } from '../analysis/fourWeekHistory.mjs'
import TodayCard from './today/TodayCard.mjs'
import SenesteVaegte from './SenesteVaegte.mjs'
import { u5TodayEnabled } from './today/flag.mjs'
import DayFeeling from '../u7/DayFeeling.mjs'
import { u7Enabled } from '../u7/flag.mjs'
import PushCard from '../u8/PushCard.mjs'
import { u8Enabled } from '../u8/flag.mjs'
import { addCalendarDays } from '../../calendarDate.js'
import { kostKlient as erKostKlient } from '../../athlete/kostValg.mjs'
import { laesNyKostugeSikkert, NY_KOSTUGE_TEKST } from '../kostplan/atlet/nyKostuge.mjs'
import { exerciseViewGroups, planLinjeForGruppe } from '../../exerciseSetView.js'
// Ordre 4328: coachens feedback på et pas; trykkede kort skjules, til beskederne er hentet igen med read_at.
import { pasFeedbackPaaHjem, pasFeedbackUge } from './pasFeedback4328.mjs'
// Ordre 4335: atleten svarer kort på feedbacken fra kortet.
import FeedbackSvar4335 from './feedbackSvar4335.mjs'
const PAS_FEEDBACK_SET = new Set()

// Ordre 4395 (Marc 17. dec.: "en knap under se dagens pas, hvor man hurtigt kan klikke ind på kost fanen"):
// kun når en godkendt kostplan dækker i dag (samme læser som Mad-rækken og Kost). Ingen plan, fejl eller
// læsning i gang giver ingen knap. Dynamisk import holder Hjems lukkede importlister uændrede.
const laesDagensKost = args => import('./today/todayRead.mjs').then(m => m.readTodayPlan(args))
function DagensKostKnap({ athleteId, today, client, read = laesDagensKost, style, onOpen }) {
  const [plan, setPlan] = useState(null)
  useEffect(() => {
    let active = true
    setPlan(null)
    Promise.resolve().then(() => read({ athleteId, today, client })).then(
      data => { if (active) setPlan(data ? { athleteId, today } : null) }, () => { if (active) setPlan(null) })
    return () => { active = false }
  }, [athleteId, today, client, read])
  if (!plan || plan.athleteId !== athleteId || plan.today !== today) return null
  return h('button', { type: 'button', style, 'data-hjem-kost-knap': '', onClick: onOpen }, 'Se dagens kost')
}

const clock = () => new Date()
const firstName = name => typeof name === 'string' ? name.trim().split(/\s+/)[0] : ''
const MONTHS = ['jan.', 'feb.', 'mar.', 'apr.', 'maj', 'jun.', 'jul.', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.']
// Ordre 1714: ferie med slutdato siger datoen og dagen efter; uden gyldig dato som før.
const holidayEnd = iso => {
  const back = /^\d{4}-\d{2}-\d{2}$/.test(String(iso)) && addCalendarDays(iso, 0) === iso ? addCalendarDays(iso, 1) : null
  return back ? { until: danishDate(iso), back: danishDate(back) } : null
}
const danishDate = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso)); return m ? `${Number(m[3])}. ${MONTHS[Number(m[2]) - 1]}` : String(iso) }
// Ordre 2740: alle ugers dato er passeret og ingen pas venter; blokken er slut uden ny blok, og atleten får det at vide én gang.
const blokSlut = (allWeeks, today) => Array.isArray(allWeeks) && allWeeks.length > 0 && typeof today === 'string' &&
  allWeeks.every(w => /^\d{4}-\d{2}-\d{2}$/.test(String(w?.start_date)) && addCalendarDays(w.start_date, 6) < today)
const labels = { holiday: 'Du er på ferie', missing: 'Programmet er ikke tilgængeligt', 'no-program': 'Din coach er ved at lægge dit program',
  'no-next': 'Intet kommende pas planlagt', done: 'Dagens pas er klaret' }

// Ordre 2517: foldens linje er navn plus de felter, der findes ("Squat · 4 sæt × 5 · 140 kg"); manglende felter udelades.
// Ordre 2569: ugens navn og blokkens navn i eyebrow'en; tom eller manglende blok giver uændret "Uge N".
function ugeTekst(week) {
  const blok = typeof week?.block_name === 'string' ? week.block_name.trim() : ''
  return blok ? `Uge ${week.week_number} · ${blok}` : `Uge ${week.week_number}`
}

function exerciseLine(e) {
  const reps = typeof e.reps === 'string' ? e.reps.trim() : Number.isFinite(e.reps) && e.reps > 0 ? String(e.reps) : ''
  const sets = Number.isInteger(e.sets) && e.sets > 0 ? `${e.sets} sæt${reps ? ` × ${reps}` : ''}` : ''
  const weight = Number.isFinite(e.recommended_weight) && e.recommended_weight > 0 ? `${e.recommended_weight.toLocaleString('da-DK')} kg` : ''
  // Ordre 2565: coachens intensitet ("RPE 8", "80%") gemmes som tekst; vises kort efter vægten, kun hvis den ikke allerede står i linjen.
  const intensity = typeof e.intensity === 'string' ? e.intensity.trim() : ''
  const line = [e.name, sets, weight].filter(Boolean).join(' · ')
  return intensity && !line.includes(intensity) ? `${line} · ${intensity}` : line
}

// Ordre 2831: top + back-off i samme løft står som ét punkt med samme planlinje som Dagens pas ("Plan: 1x3 @8 + 3x5 RPE 7");
// øvrige punkter er uændret. Vægten følger med, når rækkerne har én.
function groupLine(group) {
  if (group.rows.length < 2) return exerciseLine(group.rows[0].ex)
  const plan = planLinjeForGruppe(group)
  const weights = group.rows.map(r => r.ex.recommended_weight).filter(w => Number.isFinite(w) && w > 0)
  return [group.name, plan, weights.map(w => `${w.toLocaleString('da-DK')} kg`).join(' / ')].filter(Boolean).join(' · ')
}

export function HomeRecordCard({ record }) {
  if (!record) return null
  return h('section', { style: { ...s.card, padding: 16 }, 'aria-label': 'Ny rekord', 'data-home-record': '' },
    h('h2', { style: { ...s.text, color: '#edeae2', margin: '0 0 4px', fontWeight: 600 } },
      `Ny rekord: ${record.lift} ${formatHistoryKg(record.weight)} kg × ${record.reps}`),
    h('time', { dateTime: record.date, style: { ...s.text, fontSize: 14 } }, danishDate(record.date)))
}

// Keep the preview short without losing whitespace or splitting a surrogate pair.
// The disclosure contains only the remainder, so expanded text is not duplicated.
function coachMessageParts(content, limit = 160) {
  const characters = Array.from(content)
  if (characters.length <= limit) return { preview: content, rest: '' }
  const prefix = characters.slice(0, limit).join('')
  const boundary = prefix.search(/\s+\S*$/)
  const cut = boundary > 0 ? boundary : prefix.length
  return { preview: content.slice(0, cut), rest: content.slice(cut) }
}

// Only an explicit enabled=true renders this opt-in component. No flag reader.
// Ordre 3265: samme budskab som Hjem uden program og på ferie; Enkel visning genbruger det (HomeSession).
export function tomBudskab(kind, athlete) {
  if (kind === 'no-program') return { titel: labels['no-program'], tekst: null }
  if (kind !== 'holiday') return null
  const holiday = holidayEnd(athlete?.vacation_until)
  return { titel: holiday ? `Du er på ferie til ${holiday.until}` : labels.holiday,
    tekst: holiday ? `Din træning venter fra ${holiday.back}` : 'Din træning venter, når du er tilbage.' }
}

// Ordre 3266: Enkel visning viser én linje om det, der kommer (stævne går forud, så blokken er slut, så næste uge), med Hjems tekster.
// Stævnedagen har sit eget kort (HomeStaevnedag); coachens egen træning og læsning/fejl giver intet, som på Hjem.
export function kommerBudskab(props, kind, now) {
  if (props.coachOwnTraining === true || props.sessionReadOnly || props.programLoading || props.programError || props.offlineSnapshotAt != null) return null
  const athlete = props.athlete
  const meetDay = Boolean(athlete?.id) && props.readOnly !== true && isMeetDay(athlete, now)
  const staevne = meetDay ? null : staevneHome({ enabled: true, athlete, currentWeek: props.currentWeek, now })
  if (staevne) return { art: 'staevne', tekst: `${staevne.countdown} · Se Stævne`, rute: 'stævnedag' }
  if (kind === 'no-next' && blokSlut(props.allWeeks, calendarDay(now))) return { art: 'blok-slut', tekst: 'Blokken er slut. Din coach lægger næste blok.' }
  const uge = naesteUgeKlar({ allWeeks: props.allWeeks, currentWeek: props.currentWeek, now })
  return uge ? { art: 'naeste-uge', tekst: 'Næste uges program er klar · Se ugen', rute: 'program', ugeId: uge.id } : null
}

// Ordre 3267: "Hent igen" ved programfejl er Hjems logik; Enkel visning bruger den samme (ingen kopi, ingen ny læsning).
// latest.current skal have enabled, athlete, programLoading og onRetryProgram. weekRefresh: genhentning af en ny uge (coachens egen træning).
export function useProgramRetry(latest, athleteId) {
  const [programRetry, setProgramRetry] = useState(null)
  const programAttempt = useRef(null)
  useEffect(() => () => { programAttempt.current = null }, [])
  const retryState = programRetry?.athleteId === athleteId ? programRetry : null
  const retry = async weekRefresh => {
    const current = latest.current
    if (current.enabled !== true || current.athlete?.id !== athleteId || current.programLoading ||
        programAttempt.current?.athleteId === athleteId || typeof current.onRetryProgram !== 'function') return false
    if (weekRefresh && (current.coachOwnTraining !== true || current.sessionReadOnly)) return false
    const attempt = { athleteId, weekRefresh }
    programAttempt.current = attempt
    setProgramRetry({ ...attempt, busy: true, failed: false })
    let failed = false
    try { await current.onRetryProgram() } catch { failed = true }
    if (programAttempt.current === attempt) {
      programAttempt.current = null
      if (latest.current.enabled === true && latest.current.athlete?.id === attempt.athleteId)
        setProgramRetry({ ...attempt, busy: false, failed })
    }
    return !failed
  }
  return { retryState, programAttempt, retry }
}

// Ordre 3274: Hjems kostklient-valg (kort dagsform) som hjælper, brugt også af Enkel visning.
// Ordre 3279: søvn og smerte gælder for atleten på Hjem og i Enkel visning på samme vilkår.
export const hjemSoevnSmerte = (props, kostKlient, today) =>
  u7Enabled('dayData', props.u7DayData) && !props.sessionReadOnly && !kostKlient && !!props.athlete?.id && !!today

export const hjemKostKlient = (props, kind) => props.visKost !== false && props.athlete?.kostPakke !== false &&
  erKostKlient(props.athlete, kind !== 'no-program')

// Ordre 3274: Hjems læsning af dagens vægt og dagsform som hjælper, så Enkel visning bruger den samme.
export function useHomeTracking(props, readOverride) {
  const { enabled = false } = props
  const [tracking, setTracking] = useState(null)
  const [readAttempt, setReadAttempt] = useState(0)
  const ownTracking = enabled === true && !props.sessionReadOnly && !!props.athlete?.id &&
    typeof props.saveReadiness === 'function' && typeof props.setReadinessInput === 'function'
  const trackingId = ownTracking ? props.athlete.id : null
  const trackingDay = ownTracking ? calendarDay(props.now ?? (props.getNow ?? clock)()) : null
  const read = enabled === true ? readOverride ?? readHomeReadiness : readHomeReadiness
  useEffect(() => {
    if (!trackingId || !trackingDay) return
    let active = true
    setTracking({ status: 'loading', athleteId: trackingId, today: trackingDay })
    Promise.resolve().then(() => read({ athleteId: trackingId, today: trackingDay })).then(
      data => { if (active) setTracking(data) },
      () => { if (active) setTracking({ status: 'error', athleteId: trackingId, today: trackingDay }) })
    return () => { active = false }
  }, [trackingId, trackingDay, read, readAttempt])
  return { ownTracking, tracking, retry: () => setReadAttempt(n => n + 1) }
}

// Ordre 3735: dagen beregnes igen ved tryk. Er den skiftet siden tegningen (midnat), starter intet på den gamle dag;
// kalderen tegner Hjem igen og siger det, i stedet for at Start gør intet.
export function startVedTryk(current, model, trykNu, meldDagSkiftet) {
  if (calendarDay(trykNu) !== model.today) { meldDagSkiftet(true); return false }
  meldDagSkiftet(false)
  return startHomeSession(current, model, trykNu)
}

export default function AthleteHome(props) {
  const { enabled = false } = props
  const [tick, setTick] = useState(0)
  // Ordre 3735: dagen skiftede mellem tegning og tryk på Start; Hjem tegnes straks igen og siger det.
  const [dagSkiftet, setDagSkiftet] = useState(false)
  const headingRef = useRef(null)
  const latest = useRef(props)
  latest.current = props
  const { retryState, programAttempt, retry: retryProgramOnce } = useProgramRetry(latest, props.enabled === true ? props.athlete?.id : undefined)
  // The existing host removes write callbacks in "Se som atlet". Own coach
  // training retains them. Do not read history for a different athlete preview.
  const { ownTracking, tracking, retry: retryTracking } = useHomeTracking(props, props.readHomeReadiness)
  const recordSnapshot = useHomeRecordSnapshot(props)
  useEffect(() => {
    if (enabled !== true) return
    // Recompute Copenhagen calendar date while mounted.
    const id = setInterval(() => setTick(n => n + 1), 30000)
    return () => clearInterval(id)
  }, [enabled])
  if (enabled !== true) return null
  const { athlete, messages = [], formatMsgTime, setTab, onStartSession, onFilmSet, getNow = clock } = props
  const name = firstName(athlete?.name)
  void tick
  const now = props.now ?? getNow()
  const programLoading = props.programLoading === true || retryState?.busy === true
  const programError = props.programError || retryState?.failed === true
  const programProps = { ...props, programLoading, programError, now }
  const model = homeModel(programProps)
  const record = recordFor(recordSnapshot, now)
  const week = homeWeekOverview(programProps)
  // Ordre 2034f (Marc 23. nov.: kost er en pakke, skjult for dem uden): atletens egen læsning sætter
  // athlete.kostPakke; kun et udtrykkeligt false fjerner Kost fra Hjem (link, Mad-rækken, guiden).
  const visKost = props.visKost !== false && athlete?.kostPakke !== false
  const nutrition = visKost ? nutritionTodayModel(props.nutritionToday, model.today) : null
  const trackingData = ownTracking && tracking?.athleteId === athlete?.id && tracking?.today === model.today
    ? tracking : { status: 'loading' }
  const snapshot = homeWeekSnapshot(trackingData, athlete?.id, model.today)
  const hasWeekData = snapshot && buildAthleteWeek(snapshot, { enabled: true }).status === 'ready'
  const target = model.target
  const kommende = kommendeUgeDato(model, props.allWeeks)
  const holiday = model.kind === 'holiday' ? holidayEnd(athlete?.vacation_until) : null
  const todayCardShown = u5TodayEnabled(props.u5Today) && !props.sessionReadOnly && model.kind !== 'holiday'
  const noProgram = model.kind === 'no-program'
  // Ordre 2103 (Marc 24. nov.: "kost kan købes alene"): kostpakke og intet program gør Kost til dagens ting.
  const kostKlient = hjemKostKlient(props, model.kind)
  // Ordre 2991: søvn og smerte (U7) står ét sted: i dagsformens kort "I dag", ellers (ferie, u5 slået fra) under Mere i dag.
  const feelingOn = hjemSoevnSmerte(props, kostKlient, model.today)
  // Runde 12: Hjem kan have flyttet sig til en ny kalenderuge, mens appens indlæste uge er den
  // gamle. Registrering kræver samme uge; ellers bedes atleten genindlæse, ikke registrere forgæves.
  const overskriftUge = weekContainingToday(props.allWeeks, now) || target?.week || props.currentWeek
  const staleWeek = Boolean(target && props.currentWeek && target.week.id !== props.currentWeek.id)
  // Ordre 3179: søndag peger Hjem på mandagens pas i en uge, der ikke er begyndt. Den uge er ikke ny endnu,
  // og en genindlæsning ændrer intet; atleten får at vide, hvornår passet kan registreres.
  const futureWeek = staleWeek && typeof target.week.start_date === 'string' && model.today != null &&
    target.week.start_date.slice(0, 10) > model.today
  const retryWeek = props.coachOwnTraining === true && !props.sessionReadOnly &&
    ((staleWeek && !futureWeek) || (retryState?.weekRefresh === true && retryState.busy === true))
  // Ordre 4328: coachens ulæste feedback på et pas står ét sted (eget kort med passets dato), ikke også som seneste besked eller ulæst-linje.
  const pasFeedback = props.sessionReadOnly || props.coachOwnTraining === true ? null : pasFeedbackPaaHjem(messages, athlete?.id, PAS_FEEDBACK_SET)
  const coach = (Array.isArray(messages) ? [...messages] : []).reverse()
    .find(m => m?.sender_role === 'coach' && typeof m.content === 'string' && m.content.trim() && !(pasFeedback && m.id === pasFeedback.id))
  const coachContent = coach && messageText(coach, { hideStandaloneVideoId: true })
  // A valid technique reference can be the entire message. Keep its existing
  // conversation link useful without exposing metadata or inventing video data.
  const coachText = coach && coachMessageParts(coachContent.trim()
    ? coachContent : 'Din coach har sendt feedback på din video')
  const quietHome = props.sessionReadOnly || props.coachOwnTraining === true
  const naesteUge = quietHome || programLoading || programError || props.offlineSnapshotAt != null ? null : naesteUgeKlar({ allWeeks: props.allWeeks, currentWeek: props.currentWeek, now })
  const videoSvar = quietHome ? null : homeVideoAnswer(messages, athlete?.id)
  // Ordre 4292 (Marc 15. dec.: "når den samme ting opstår 2 gnge"): er det ulæste kun videosvaret, som kortet
  // "Svar på din video" allerede viser, står linjen ikke også over kortet; linjens ord bliver kortets overskrift.
  const ulaesteBeskeder = unreadCoachCount(pasFeedback ? messages.filter(m => m?.id !== pasFeedback.id) : messages, athlete?.id), ulaesteVideoer = unreadVideoCount(athlete?.id)
  const linjeIKort = Boolean(videoSvar) && ulaesteBeskeder === 0 && ulaesteVideoer === 1
  const unreadLabel = quietHome || linjeIKort ? null
    : unreadCoachLabel(ulaesteBeskeder, ulaesteVideoer, { checkinSvar: unreadAreCheckinReplies(messages, athlete?.id) })
  const namedExercises = target?.session.exercises.filter(e => typeof e.name === 'string' && e.name.trim()) ?? []
  const canStart = !props.sessionReadOnly && typeof onStartSession === 'function'
  const go = route => () => latest.current.setTab?.(route)
  const start = () => {
    const current = latest.current
    if (programAttempt.current?.athleteId === current.athlete?.id || current.programLoading) return false
    if (current.coachOwnTraining === true && current.currentWeek?.id !== model.target?.week.id) return false
    return startVedTryk(current, model, current.getNow ? current.getNow() : current.now ?? clock(),
      skiftet => { setDagSkiftet(skiftet); if (skiftet) setTick(n => n + 1) })
  }
  const retryProgram = () => retryProgramOnce(retryWeek)
  const ugeNoteTekst = typeof props.currentWeek?.coach_note === 'string' ? props.currentWeek.coach_note.trim() : ''
  const ugeNote = ugeNoteTekst && !programLoading && !programError ? coachMessageParts(ugeNoteTekst, 110) : null
  // Ordre 2981: på stævnedagen er Entropi 2-kortet (HomeStaevnedag, monteret af HomeSession) den ene stævneindgang;
  // det gamle kort skjules, og dagens pas får en almindelig knap. Uden kortet (skrivebeskyttet, coachens egen træning) som før.
  const meetEntry = Boolean(athlete?.id) && props.readOnly !== true && props.coachOwnTraining !== true && isMeetDay(athlete, now)
  const link = (route, text, style = s.secondary) => h('button', { key: route, type: 'button', style,
    disabled: typeof setTab !== 'function', onClick: go(route) }, text)
  return h('main', { style: s.page, 'aria-label': 'Hjem', 'data-entropi2-home': '' },
    // Nedtælling til stævne øverst (genbruger den gamle Hjems staevneHome, ingen ny regnemåde). Skjult uden dato eller efter datoen.
    !props.coachOwnTraining && !meetEntry && renderStaevneHome(h, { enabled: true, athlete, currentWeek: props.currentWeek, now, setTab }),
    // Marc 3. nov.: datoen stod tre gange (topbjaelke, her og i kortet). Topbjaelken viser datoen;
    // her kun ugen, og kortet siger "I dag" eller en dansk dato.
    // Ordre 3370a (Marc 8. dec.): søndag aften står ugen nu, ikke næste pas' uge, til mandag kl. 00 (samme uge som "Ugen: N af M pas").
    !programLoading && !programError && props.offlineSnapshotAt == null && overskriftUge?.week_number != null && h('p', { style: s.eyebrow }, ugeTekst(overskriftUge)),
    // Marc 3. nov.: overskriften maa ikke spoerge til et pas, der allerede er klaret.
    h('h1', { ref: headingRef, tabIndex: -1, style: s.title }, model.kind === 'done' ? (name ? `Godt arbejde i dag, ${name}` : 'Godt arbejde i dag')
      : target ? (name ? `Klar til dit pas, ${name}?` : 'Klar til dit pas?') : (name ? `Dit overblik, ${name}` : 'Dit overblik')),
    // Ordre 1669 (Marc 17. nov.: beskeder er eneste kanal for skade og sygdom): med ord og ét tryk, kun ved ulæste.
    // Ordre 1671: samme linje tæller også delte videoer, coachen har svaret på.
    // Tæller kun coachens ulæste beskeder fra den eksisterende beskedlæsning; teksten gentages ikke her.
    // Ordre 4278: står linjen allerede over det åbne check-in (HomeSession), vises den ikke to gange.
    pasFeedback && h('button', { type: 'button', style: { ...s.secondary, marginTop: 0, marginBottom: 20, textAlign: 'left', borderColor: '#c8923a' },
      'data-pas-feedback': pasFeedback.dato, disabled: typeof setTab !== 'function', onClick: () => {
        PAS_FEEDBACK_SET.add(pasFeedback.id)
        // Læst ved tryk (samme read_at som Beskeder); uden klient åbnes passet alligevel.
        // Dynamisk import holder Hjems lukkede importlister uændrede.
        const id = pasFeedback.id, read_at = new Date().toISOString()
        Promise.resolve(props.u5Client ?? import('../../supabase.js').then(m => m.supabase))
          .then(client => client.from('messages').update({ read_at }).eq('id', id).is('read_at', null)).then(() => {}, () => {})
        const ugeId = pasFeedbackUge(props.allWeeks, pasFeedback)
        if (ugeId != null) { try { sessionStorage.setItem('entropi-se-ugen-2909', String(ugeId)) } catch { /* uden signal åbner Program som før */ } }
        go('program')()
      } },
      h('strong', null, `Coachens feedback på dit pas ${pasFeedback.datoTekst}`), h('br'),
      h('span', null, `${pasFeedback.titel}: ${pasFeedback.tekst}`), h('br'),
      h('span', { style: { fontSize: '0.8rem' } }, 'Se passet')),
    pasFeedback && h(FeedbackSvar4335, { key: `svar:${pasFeedback.id}`, feedback: pasFeedback, athleteId: athlete?.id, client: props.u5Client, styles: s }),
    unreadLabel && !props.nyBeskedOeverst && h('button', { type: 'button', style: { ...s.secondary, marginTop: 0, marginBottom: 20, textAlign: 'left', borderColor: '#c8923a' },
      'data-ny-besked': '', disabled: typeof setTab !== 'function', onClick: go('beskeder') },
      unreadLabel),
    // Ordre 2902: varig linje (ikke toast), når næste uges program er lagt; åbner Program. Væk, når ugen er begyndt.
    naesteUge && h('button', { type: 'button', style: { ...s.secondary, marginTop: 0, marginBottom: 20, textAlign: 'left' },
      'data-naeste-uge': '', disabled: typeof setTab !== 'function', onClick: () => {
        // Ordre 2909: engangssignal, så Program åbner på den uge (sessionStorage, slettes af Program ved læsning).
        try { sessionStorage.setItem('entropi-se-ugen-2909', String(naesteUge.id)) } catch { /* uden signal åbner Program som før */ }
        go('program')()
      } },
      'Næste uges program er klar · Se ugen'),
    // Ordre 2767: coachens fokus fra det ulæste videosvar løftet op over dagens pas; ulæste beskeder nyere end svaret går forud.
    videoSvar && h('section', { style: s.card, 'aria-label': 'Fra din coach', 'data-video-svar': '' },
      h('p', { style: s.eyebrow }, 'Fra din coach', h('span', { 'data-spor-maerke': 'Teknik' }, ' · Teknik')),
      h('h2', { style: s.heading }, linjeIKort ? unreadCoachLabel(0, 1) : 'Svar på din video'),
      h('p', { style: { ...s.text, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' } }, videoSvar.text),
      link('beskeder', 'Se svaret')),
    // U9 (Marc 11. nov.): genvejen til dagens eller næste pas er det første, atleten møder; resten rykker ned.
    // Ordre 2035f: kortet er almindeligt (designretning A); den ene amber knap gør det til hovedkortet.
    h('section', { style: { ...s.card, marginBottom: 8 }, 'aria-label': 'Dit næste pas', 'aria-busy': programLoading, 'data-u9-pas': '' },
      !(programLoading || programError || noProgram) && h('p', { style: s.eyebrow }, target ? model.kind === 'today' ? 'Dagens pas' : 'Næste træning' : 'Dit program'),
      h('h2', { style: s.heading }, programLoading || programError ? 'Dit program'
        : kostKlient ? 'Din kost i dag'
        : target?.session.title || (target ? 'Træning' : holiday ? `Du er på ferie til ${holiday.until}` : labels[model.kind] || labels.missing)),
      target ? h('div', null,
        // Ordre 3050: pas i en uge, der ikke er begyndt, får dag og dato; første uge også én linje om ugens start.
        kommende ? h('p', { style: s.text, 'data-kommende-dato': '' }, kommende.dag)
          : model.date && model.date !== model.today && h('p', { style: s.text }, danishDate(model.date)),
        kommende?.foersteUge && h('p', { style: s.text, 'data-foerste-uge': '' }, kommende.foersteUge),
        !props.sessionReadOnly && h('button', { type: 'button', style: meetEntry ? { ...s.secondary, marginTop: 16 } : s.primary, 'data-pas-start': '', disabled: !canStart || staleWeek || props.sessionLoading === true || model.logs === 'loading' || model.logs === 'error', onClick: start },
          model.kind === 'today' ? 'Start dagens pas' : 'Start næste pas'),
        // Ordre 4395: "Se dagens kost" lige under pasknappen, samme stil og størrelse, kun med kostplan i dag.
        !props.sessionReadOnly && visKost && athlete?.id && model.today && typeof setTab === 'function' && h(DagensKostKnap, {
          key: `kost:${athlete.id}:${model.today}`, athleteId: athlete.id, today: model.today, client: props.u5Client, read: props.laesDagensKost,
          style: { ...(meetEntry ? { ...s.secondary, marginTop: 16 } : s.primary), marginTop: 8 }, onOpen: go('kost') }),
        !props.sessionReadOnly && (staleWeek ? h('p', { role: 'status', style: s.text, ...(futureWeek ? { 'data-uge-ikke-begyndt': '' } : {}) }, futureWeek
          ? `Passet hører til næste uge. Du kan registrere det fra ${danishDate(target.week.start_date.slice(0, 10))}.`
          : retryWeek
          ? 'En ny uge er startet. Hent programmet igen for at registrere passet.'
          : 'En ny uge er startet. Genindlæs siden for at registrere passet.')
          : !canStart ? h('p', { role: 'status', style: s.text }, 'Passet kunne ikke åbnes. Prøv at genindlæse siden.')
          : dagSkiftet && h('p', { role: 'status', style: s.text, 'data-dag-skiftet': '' }, 'Dagen er skiftet, og Hjem er opdateret. Tryk på Start igen.')),
        // Ordre 3596: sætloggen hentes eller kunne ikke hentes; så står der hverken "0 af N" eller en aktiv start.
        model.logs === 'loading' && h('p', { role: 'status', style: s.text, 'data-saetlog': 'henter' }, 'Henter dine sæt…'),
        model.logs === 'error' && h('p', { role: 'alert', style: s.text, 'data-saetlog': 'fejl' }, 'Dine sæt kunne ikke hentes. Prøv igen.'),
        model.logs === 'error' && typeof props.onRetryExerciseLogs === 'function' && h('button', { type: 'button', style: s.secondary, 'data-saetlog-igen': '', onClick: () => props.onRetryExerciseLogs() }, 'Hent igen'),
        // Ordre 2848: antal sæt og ugetal står i én linje under Start.
        (model.logged != null || week?.line) && h('p', { style: { ...s.text, margin: '8px 0 0' }, ...(week?.line ? { 'data-week-sessions': '' } : {}) },
          [model.logged != null ? `${model.logged} af ${model.total} sæt klaret` : null, week?.line].filter(Boolean).join(' · ')),
        (namedExercises.length > 0 || target.session.exercises.some(e => e.note)) && h('details', {
          key: `${target.week.id}:${target.session.id}`, 'data-home-session-details': '' },
          h('summary', { style: { ...s.text, minHeight: 44, cursor: 'pointer' } }, 'Se øvelser og coachnoter'),
          namedExercises.length > 0 && h('ul', { style: { ...s.text, listStylePosition: 'inside', paddingInlineStart: 0 } }, ...exerciseViewGroups(namedExercises).map(g => h('li', { key: g.rows[0].ex.id }, groupLine(g)))),
          ...target.session.exercises.filter(e => e.note).map(e => h('p', { key: e.id, style: s.text }, `Coach · ${e.name || 'Øvelse'}: ${e.note}`))))
        : kostKlient ? h('div', null,
          h(KostKlientTekst, { key: `ny:${athlete?.id}:${model.today}`, athleteId: athlete?.id, today: model.today, client: props.u5Client,
            read: props.laesNyKostuge, text: nutrition?.text || 'Din kostplan er klar. Åbn Kost for dagens måltider.' }),
          h('button', { type: 'button', style: s.primary, disabled: typeof setTab !== 'function', onClick: go('kost') }, 'Åbn kost'))
        : noProgram && !programLoading && !programError ? null
        : h('p', { role: programError && !programLoading ? 'alert' : 'status', style: s.text }, programLoading ? 'Indlæser dit program…'
          : programError ? 'Programmet kunne ikke hentes. Tjek din forbindelse og prøv igen.'
          : model.kind === 'holiday' ? holiday ? `Din træning venter fra ${holiday.back}` : 'Din træning venter, når du er tilbage.'
          : props.offlineSnapshotAt != null ? 'Opdatér programmet, når du har net, før du registrerer et pas.'
          : model.kind === 'done' ? (model.naeste ? `Næste: ${model.naeste.title}, ${dagOgDato(model.naeste.date).toLowerCase()}` : 'Næste pas står under Program.')
          : model.kind === 'no-next' && blokSlut(props.allWeeks, model.today) ? 'Blokken er slut. Din coach lægger næste blok.'
            : 'Se programmet eller kontakt din coach.'),
      (retryWeek || (!programLoading && (programError || props.offlineSnapshotAt != null))) && h('button', {
        type: 'button', style: s.primary, disabled: programLoading || typeof props.onRetryProgram !== 'function', onClick: retryProgram,
      }, retryWeek && programLoading ? 'Henter…' : 'Hent igen'),
      props.sessionRootRef && h('section', { ref: props.sessionRootRef, 'aria-label': 'Dit valgte pas' }),
      // Ordre 1714: uden program er der intet at åbne; den ene handling er en besked til coachen.
      // Ordre 2035f: programmet ligger også i bundmenuen, så vejen dertil er et tekstlink, ikke endnu en knap.
      noProgram ? link('beskeder', 'Skriv til din coach', s.link) : link('program', model.kind === 'done' && model.naeste ? 'Se i Program' : 'Se mit program', s.link)),
    // Ordre 2519: coachens ugenote (som Program viser) møder også atleten på Hjem; ca. tre linjer, resten foldet. Tom note: intet.
    ugeNote && h('section', { style: { ...s.card, marginBottom: 8 }, 'aria-label': 'Fra din coach, ugens note', 'data-coach-ugenote': '' },
      h('p', { style: s.eyebrow }, 'Fra din coach'),
      h('p', { style: { ...s.text, margin: 0 } }, ugeNote.preview),
      ugeNote.rest && h('details', null,
        h('summary', { style: { ...s.text, minHeight: 44, cursor: 'pointer' } }, 'Læs resten af noten'),
        h('p', { style: s.text }, ugeNote.rest))),
    !target && week?.line && h('p', { style: { ...s.muted, padding: '0 4px' }, 'data-week-sessions': '' }, week.line),
    // Ordre 2035f (Dhurva 2068): en ny klient har lige set guiden med tre trin (2065), som dækker de samme emner.
    // Introen her vises derfor kun, når guiden ikke er gennemført; ellers er guiden den ene intro.
    !props.sessionReadOnly && athlete?.onboarding_completed_at == null && h(HomeOnboarding, { enabled, athleteId: athlete?.id, firstName: name, storage: props.storage, headingRef,
      canLogReadiness: typeof props.saveReadiness === 'function' && typeof props.setReadinessInput === 'function',
      canLogWeight: typeof props.logWeight === 'function' && typeof props.setWeightInput === 'function', visKost, kostKlient,
      todayCard: u5TodayEnabled(props.u5Today) }),
    // U5: "I dag" øverst med det, der mangler, og let logning. Bag sit eget flag.
    // Ordre 2725: under ferie står "I dag" med "Mangler" ikke; vægt og dagsform står i QuickLogs uden presning.
    todayCardShown && h(TodayCard, { ...props, key: `u5:${athlete?.id}:${model.today}`, today: model.today, trackingData, visKost, kortDagsform: kostKlient,
      u5Training: model.kind === 'today' || model.kind === 'done' ? { kind: model.kind, logged: model.logged, total: model.total,
        exercises: target?.session.exercises } : null }),
    // Ordre 4199: de seneste vejninger, også den fra ugens check-in, som ét lille kort under "I dag".
    !props.sessionReadOnly && model.kind !== 'holiday' && h(SenesteVaegte, { weightLogs: props.weightLogs, athleteId: athlete?.id, today: model.today }),
    record && h(HomeRecordCard, { record }),
    // Ordre 1542 (Marc 16. nov.: "pas på at det ikke er gentagelser på siderne"): når "I dag" vises,
    // står vægt og dagsform kun dér; QuickLogs beholder den fulde dagsform, som "Udfyld dagsform" åbner.
    h(QuickLogs, { ...props, key: `${athlete?.id}:${model.today}`, today: model.today, getNow, kortDagsform: kostKlient,
      todayCard: todayCardShown,
      trackingData, onRetry: retryTracking }),
    // Ordre 4012 (Marc 7. dec.: atleterne er forvirrede): formularen åbner lige under Udfyld dagsform;
    // søvn og smerte står derefter som egen blok "Søvn og smerte", ikke som endnu en "Dagsform".
    feelingOn && todayCardShown && h(DayFeeling, {
      key: `u7:${athlete.id}:${model.today}`, athleteId: athlete.id, today: model.today, client: props.u5Client, storage: props.storage }),
    // Marc 3. nov.: videocoachen skal kunne naas direkte fra startsiden. Ordre 2629: uden for den foldede "Mere i dag", saa det er ét tryk.
    !props.sessionReadOnly && h('button', { type: 'button', style: { ...s.secondary, marginTop: 0, marginBottom: 20 }, 'data-film-set': '',
      disabled: typeof onFilmSet !== 'function', onClick: () => latest.current.onFilmSet?.() }, 'Film et sæt til videocoach'),
    // Ordre 1541 (Marc 16. nov.: "pas på at det ikke føles for overvældende ... gem det i under kategorierne"):
    // træning og dagens logning står øverst; alt sekundært ligger samlet bag "Mere i dag".
    // Ordre 2370 (fund 11): foldet er Mere i dag næsten tomt, så ingen kortramme om det.
    h('details', { style: { padding: '0 4px', marginBottom: 20 }, 'data-home-mere': '' },
      h('summary', { style: { ...s.text, minHeight: 44, cursor: 'pointer', fontWeight: 600 } }, 'Mere i dag'),
      // U7: søvn og smerte som tal, kun når tabellen findes. Uden den er forsiden som i U6.
      // Ordre 2991: her kun, når kortet "I dag" ikke vises; ellers står de i dagsformen dér.
      feelingOn && !todayCardShown && h(DayFeeling, {
        key: `u7:${athlete.id}:${model.today}`, athleteId: athlete.id, today: model.today, client: props.u5Client, storage: props.storage }),
      // U8: påmindelse og coachsvar som push, kun når pakke D og nøglen findes. Ellers som i U7.
      u8Enabled('push', props.u8Push) && !props.sessionReadOnly && athlete?.id && h(PushCard, {
        key: `u8:${athlete.id}`, athleteId: athlete.id, client: props.u5Client, storage: props.storage, setTab: props.setTab }),
      !props.sessionReadOnly && h(HomeCheckIn, { enabled, athleteId: athlete?.id, now, onHoliday: props.onHoliday, allWeeks: props.allWeeks, storage: props.storage,
        // Ordre 2949: Send til coach skriver til weekly_checkin_v1 (i prod siden 5. dec.). checkinSend: false giver ren kladde.
        sendEnabled: props.checkinSend !== false, client: props.u5Client }),
      week?.plan && h('details', { style: s.card, 'data-home-week-plan': '', name: MERE_GRUPPE },
        h('summary', { style: { ...s.text, cursor: 'pointer', minHeight: 44 } }, 'Se ugens plan'),
        h(WeekPlan, week.plan)),
      nutrition && !kostKlient && h('button', { type: 'button',
        style: { ...s.secondary, marginTop: 0, marginBottom: 20, textAlign: 'left' },
        disabled: typeof setTab !== 'function', onClick: go('kost') }, nutrition.text),
      // Ordre 2908 (Marc 23. nov.: "ui lidt mindre rodet for atleten"): ét sted til coachens svar. Er ulæst-linjen eller videosvaret
      // øverst, fører de til samtalen; "Se besked og video" nederst vises kun, når ingen af dem er der.
      coach && !unreadLabel && !videoSvar && h('section', { style: s.card, 'aria-label': 'Fra din coach' },
        h('p', { style: s.eyebrow }, 'Fra din coach', h('span', { 'data-spor-maerke': sporOrd(coach) }, ` · ${sporOrd(coach)}`)),
        h('h2', { style: s.heading }, 'Seneste besked'),
        h('p', { style: s.text }, coachText.preview),
        coachText.rest && h('details', null,
          h('summary', { style: { ...s.text, minHeight: 44, cursor: 'pointer' } }, 'Læs resten af beskeden'),
          h('p', { style: s.text }, coachText.rest)),
        coach?.created_at && typeof formatMsgTime === 'function' && h('p', { style: s.text }, formatMsgTime(coach.created_at)),
        link('beskeder', 'Se besked og video')),
      // Presentation only: the host passes its existing confirmed coach ownership decision.
      props.coachOwnTraining !== true && h('h2', { style: s.heading }, 'Resten af din dag'),
      props.coachOwnTraining !== true && h('nav', { style: s.links, 'aria-label': 'Genveje' },
        link('fremgang', 'Analyse'), visKost && !nutrition && link('kost', 'Kost'),
        link('mobilisering', 'Mobilitet'), !coach && !noProgram && link('beskeder', 'Din coach')),
      hasWeekData && h('details', { style: { ...s.card, marginTop: 20 }, 'data-home-week-tracking': '' },
        h('summary', { style: { ...s.text, minHeight: 44, cursor: 'pointer' } }, 'Ugen i korte træk'),
        h(AthleteWeek, { enabled: true, snapshot, compactHome: true }))))
}

// Ordre 2145 (Marc 24. nov.): dagen efter kostugens sidste dag og indtil en ny uge er sendt står der "Ny kostuge er på vej fra Marc".
// Uden hul, under læsning og ved læsefejl står den gamle tekst.
function KostKlientTekst({ athleteId, today, client, read, text }) {
  const [hul, setHul] = useState(null)
  useEffect(() => {
    if (!athleteId || !today) return undefined
    let active = true
    Promise.resolve((read ?? laesNyKostugeSikkert)({ athleteId, today, client }))
      .then(value => { if (active) setHul(value === true) }, () => { if (active) setHul(false) })
    return () => { active = false }
  }, [athleteId, today, client, read])
  return h('p', { style: s.text, ...(hul ? { 'data-ny-kostuge': '' } : {}) }, hul ? NY_KOSTUGE_TEKST : text)
}
