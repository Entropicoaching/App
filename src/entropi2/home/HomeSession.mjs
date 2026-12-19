import { createElement as h, useEffect, useRef, useState } from 'react'
import AthleteHome, { tomBudskab, kommerBudskab, useProgramRetry, useHomeTracking, hjemKostKlient, hjemSoevnSmerte } from './AthleteHome.mjs'
import QuickLogs from './QuickLogs.mjs'
import DayFeeling from '../u7/DayFeeling.mjs'
import { readHomeRpeLastTime } from './homeRpeRead.mjs'
import { videoFocusForExercise, withConversationMessages, unreadCoachCount, unreadVideoCount, unreadCoachLabel, unreadAreCheckinReplies } from './ulaestBesked.mjs'
import { readHomeLastSets } from './homeLastSetRead.mjs'
import { readCoachWarmup } from '../session/opvarmning/coachWarmup.mjs'
import { withWarmupBlocks } from '../session/opvarmning/opvarmningBlok.mjs'
import { mountHomeSession } from './homeSessionBridge.mjs'
import { subscribeSessionRecordCelebrations } from '../session/sessionRecordCelebration.mjs'
import { createSessionRecordReceipts } from '../session/sessionRecordReceipt.mjs'
import AtletUgevideo from '../../ugevideo/AtletUgevideo.mjs'
import HomeOnboarding from '../onboarding/AthleteIntroduction.mjs'
import AfbrudtVideo from './AfbrudtVideo.mjs'
import HomeStaevnedag from './HomeStaevnedag.mjs'
import { checkinKanVises } from './checkinAabnerUge.mjs'
import { homeStyles } from './homeStyles.mjs'
import { isRestTimerHidden } from '../../restTimerVisning.js'
import { isEnkelVisning, sendRetSignal, markerEnkelProgram, markerEnkelHjem } from '../../enkelVisning.js'
import { homeModel } from './homeModel.mjs'
import { homeGem } from '../enkel/enkelPas.mjs'
import { ugeLinje } from '../enkel/enkelFremgang.mjs'
import EnkelRekord from '../enkel/EnkelRekord.mjs'
import { forrigeUgeMandag, pasUdenLogs, readForrigeUgeLogs } from '../enkel/forrigeUge.mjs'
import { writeSessionRating } from './homeSessionRating.mjs'
import { sendPasNoteTilCoach } from './pasNoteTilCoach.mjs'
import { opdaterKostPakke, lytTilForgrund } from '../../athlete/kostPakkeLive.mjs'
import { maaLaeseProgram } from './programLive.mjs'
import { lytCheckinSendt, medCheckinVaegt } from '../checkin/checkinSendtSignal.mjs'
import { atletIkontal } from '../conversation/lukSvarNotifikationer.mjs'
import { AtletRapportLinje } from '../rapport/RapportHjem.mjs'
import { farve } from '../../tema/byggeklodser.mjs'

const enkelFornavn = name => typeof name === 'string' ? name.trim().split(/\s+/)[0] : ''

// Ordre 3274: Enkel visning viser Hjems egen vægt og dagsform (QuickLogs, samme læsning og skriver), ikke en kopi.
function EnkelLog(props) {
  const { ownTracking, tracking, retry } = useHomeTracking(props, props.readHomeReadiness)
  const model = homeModel({ ...props, now: props.now ?? props.getNow?.() ?? new Date() })
  const trackingData = ownTracking && tracking?.athleteId === props.athlete?.id && tracking?.today === model.today ? tracking : { status: 'loading' }
  if (!ownTracking || props.sessionReadOnly || model.kind === 'holiday' || !model.today) return null
  const kostKlient = hjemKostKlient(props, model.kind)
  return h('div', null,
    h(QuickLogs, { ...props, key: `${props.athlete.id}:${model.today}`, today: model.today,
      kortDagsform: kostKlient, todayCard: false, trackingData, onRetry: retry }),
    // Ordre 3279: Hjems egen DayFeeling (søvn og smerte), samme skriver og vilkår som på Hjem.
    hjemSoevnSmerte(props, kostKlient, model.today) && h(DayFeeling, {
      key: `u7:${props.athlete.id}:${model.today}`, athleteId: props.athlete.id, today: model.today, client: props.u5Client, storage: props.storage }))
}

// Ordre 2974: kortet hentes først, når ugen giver grund til det (bundleStoerrelse). Fejler hentningen, vises intet.
function HomeCheckinAabner(props) {
  const [Kort, setKort] = useState(null)
  useEffect(() => {
    let active = true
    import('./HomeCheckinAabner.mjs').then(mod => { if (active) setKort(() => mod.default) }, () => {})
    return () => { active = false }
  }, [])
  return Kort ? h(Kort, props) : null
}

// Ordre 3347: enkel visning viser Hjems egen check-in-påmindelse, også når et pas er sprunget over.
// Hentes først i enkel visning (bundleStoerrelse). Fejler hentningen, vises intet.
function EnkelCheckinPaamindelse(props) {
  const [Kort, setKort] = useState(null)
  useEffect(() => {
    let active = true
    import('../enkel/EnkelCheckinPaamindelse.mjs').then(mod => { if (active) setKort(() => mod.default) }, () => {})
    return () => { active = false }
  }, [])
  return Kort ? h(Kort, props) : null
}

// Ordre 3190: listen hentes først, når atleten har slået enkel visning til (bundleStoerrelse). Fejler hentningen, vises intet.
function EnkelUge(props) {
  const [Liste, setListe] = useState(null)
  useEffect(() => {
    let active = true
    import('../enkel/EnkelUge.mjs').then(mod => { if (active) setListe(() => mod.default) }, () => {})
    return () => { active = false }
  }, [])
  return Liste ? h(Liste, props) : null
}

// Ordre 3289: kostlinjen i enkel visning hentes først, når enkel visning er slået til (bundleStoerrelse). Fejler hentningen, vises intet.
function EnkelKostHjem(props) {
  const [Kort, setKort] = useState(null)
  useEffect(() => {
    let active = true
    import('../enkel/EnkelKost.mjs').then(mod => { if (active) setKort(() => mod.default) }, () => {})
    return () => { active = false }
  }, [])
  return Kort ? h(Kort, props) : null
}

// Ordre 3332: dagen og om atleten er kostklient (samme afgørelse som fuld Hjem), til Enkel visnings kostlinje.
function enkelKostBasis(props) {
  const model = homeModel({ ...props, now: props.now ?? props.getNow?.() ?? new Date() })
  return { today: model.today, kostKlient: hjemKostKlient(props, model.kind) }
}

// Functional opt-in entry, entirely within the home namespace.
export default function HomeSession(hostProps) {
  // Ordre 3432: værtens beskeder plus dem, samtalen har hentet siden, så Hjem viser coachens nyeste besked.
  // Ordre 4162: coachens opvarmningsøvelser står som én blok i passet og tæller ikke som passets sæt.
  // Ordre 4199: et sendt check-in er et varigt signal på Hjem (ingen toast): Hjem tegnes igen, så påmindelsen går væk,
  // og check-in'ets vejning står i Hjems vægt, til værten selv har en nyere vægtliste.
  const [checkinSendt, setCheckinSendt] = useState(null)
  const vaert = useRef(hostProps)
  vaert.current = hostProps
  useEffect(() => lytCheckinSendt(signal => {
    const current = vaert.current
    if (current.enabled === true && signal.athleteId === current.athlete?.id)
      setCheckinSendt(prev => ({ athleteId: signal.athleteId, base: current.weightLogs, n: (prev?.n ?? 0) + 1 }))
  }), [])
  const basis = hostProps.enabled === true && hostProps.athlete?.id
    ? withWarmupBlocks({ ...hostProps, messages: withConversationMessages(hostProps.messages, hostProps.athlete.id) }) : hostProps
  const props = checkinSendt && checkinSendt.athleteId === basis.athlete?.id && basis.enabled === true
    ? { ...basis, weightLogs: medCheckinVaegt(basis.weightLogs, checkinSendt.athleteId, checkinSendt.base) } : basis
  const root = useRef(null), latest = useRef(props), bridge = useRef(null)
  const records = useRef(null)
  if (!records.current) records.current = createSessionRecordReceipts()
  // Ordre 3563: ugen, hvis sæt er hentet mindst én gang. Genhentningen efter hvert gemt sæt skjuler ikke Enkels knapper.
  const logsHentetUge = useRef(null)
  if (props.exerciseLogsLoading !== true && props.exerciseLogsError !== true && props.currentWeek?.id != null) logsHentetUge.current = props.currentWeek.id
  const [loading, setLoading] = useState(false)
  const sessionRecordReceipts = records.current.read(props)
  const athleteId = props.enabled === true ? props.athlete?.id : undefined
  // Ordre 1594: ét opslag pr. atlet, om seneste loggede dag havde RPE; fejl eller skrivebeskyttet giver false.
  const [rpeLast, setRpeLast] = useState(null)
  const rpeRead = props.readHomeRpeLastTime ?? readHomeRpeLastTime
  const rpeWriter = typeof props.onLogSet === 'function' && typeof props.setLogInputs === 'function'
  const rpeUsedLastTime = rpeLast != null && rpeLast.athleteId === athleteId && rpeLast.used === true
  // Ordre 2072: ét opslag pr. atlet af seneste sæt pr. øvelsesnavn til "Sidst:" i passet; kun svaret for den viste atlet bruges.
  const [lastSets, setLastSets] = useState(null)
  const lastSetsRead = props.readHomeLastSets ?? readHomeLastSets
  const lastSetsByName = lastSets != null && lastSets.athleteId === athleteId ? lastSets.map : undefined
  // Ordre 1704: ét opslag pr. atlet af coachens opvarmning; kun svaret for den viste atlet bruges.
  const [warmupRead, setWarmupRead] = useState(null)
  const warmupReader = props.readCoachWarmupTemplates ?? readCoachWarmup
  const warmupShown = warmupRead != null && warmupRead.athleteId === athleteId
  const coachWarmupTemplates = warmupShown ? warmupRead.templates : []
  // Ordre 1881: en fejlet læsning (svar med failed, eller et kastet kald) vises i passet.
  const coachWarmupFailed = warmupShown && warmupRead.failed === true
  latest.current = props.enabled === true ? { ...props, sessionRecordReceipts, lastSetsByName, rpeUsedLastTime, coachWarmupTemplates, coachWarmupFailed } : props
  // Ordre 2033f: atletens eget valg under Mig (huskes pr. atlet paa telefonen); kun visningen af pausetimeren.
  // Ordre 2781: coachens videofokus ved øvelsens løft, læst fra de delte videoer Hjem allerede har.
  if (props.enabled === true) latest.current.videoFocusFor = (name, now) => videoFocusForExercise(athleteId, name, now)
  if (props.enabled === true) latest.current.restTimerHidden = isRestTimerHidden(athleteId, props.storage)
  // Ordre 4228: fremgangen i passet læses først, når atleten åbner den; læseren hentes ved kald.
  if (props.enabled === true) latest.current.readHovedloeftFremgang = props.readHovedloeftFremgang ??
    (() => import('../session/fremgang/fremgangRead.mjs').then(m => m.readHovedloeftFremgang({ athleteId })))
  // Ordre 2980: vurderingen af passet gemmes her, fordi Hjem ikke får saveFeedback; en egen skriver (props.saveFeedback) vinder.
  // Ordre 3372: med athleteId lægges vurderingen i saveFeedbacks kø ved netfejl (svar VURDERING_I_KOE).
  if (props.enabled === true && props.readOnly !== true && props.coachOwnTraining !== true && rpeWriter)
    latest.current.rateSession = (sessionId, rating, comment) => Promise.resolve(typeof props.saveFeedback === 'function'
      ? props.saveFeedback(sessionId, { rating, comment: comment || null })
      : writeSessionRating({ sessionId, rating, comment, client: props.sessionRatingClient, athleteId })).then(ok => {
      // Ordre 4252: en gemt note til coachen sendes også som besked, så den står i coachens Indbakke.
      if (ok === true && typeof comment === 'string' && comment.trim()) sendPasNoteTilCoach({ athleteId, sessionId, rating, note: comment,
        title: (props.currentWeek?.sessions || []).find(s => String(s?.id) === String(sessionId))?.title,
        client: props.sessionRatingClient, storage: props.storage }).catch(() => {})
      return ok
    })
  useEffect(() => {
    if (props.enabled !== true || !athleteId || !rpeWriter) return
    let active = true
    Promise.resolve().then(() => rpeRead({ athleteId })).then(
      used => { if (active) setRpeLast({ athleteId, used: used === true }) }, () => {})
    return () => { active = false }
  }, [props.enabled, athleteId, rpeWriter, rpeRead])
  useEffect(() => {
    if (props.enabled !== true || !athleteId || !rpeWriter) return
    let active = true
    Promise.resolve().then(() => lastSetsRead({ athleteId })).then(
      map => { if (active) setLastSets({ athleteId, map: map && typeof map === 'object' ? map : {} }) }, () => {})
    return () => { active = false }
  }, [props.enabled, athleteId, rpeWriter, lastSetsRead])
  useEffect(() => {
    if (props.enabled !== true || !athleteId) return
    let active = true
    Promise.resolve().then(() => warmupReader({ athleteId })).then(
      read => { if (active) setWarmupRead({ athleteId, ...warmupAnswer(read) }) },
      () => { if (active) setWarmupRead({ athleteId, templates: [], failed: true }) })
    return () => { active = false }
  }, [props.enabled, athleteId, warmupReader])
  // Ordre 3051: en klient uden kostpakke får Kost og "Log mad", når coachen aktiverer første kostplan, uden genindlæsning.
  // Læses ved skift til Hjem og når appen kommer i forgrunden (højst én læsning pr. 60 s). Kun atleten selv.
  // Feltet sættes på den viste række; en kopi af logInputs får værten (AthleteView) til at tegne fanen igen.
  const kostLive = props.enabled === true && props.readOnly !== true && props.coachOwnTraining !== true &&
    typeof props.setLogInputs === 'function' && props.athlete?.kostPakke === false
  useEffect(() => {
    if (!kostLive || !athleteId) return undefined
    let active = true
    const opdater = () => {
      const current = latest.current
      if (!active || current.athlete?.id !== athleteId) return
      opdaterKostPakke(current.athlete, { read: current.readKostPakke, client: current.kostPakkeClient,
        onAktiveret: () => { if (active) latest.current.setLogInputs?.(prev => ({ ...prev })) } }).catch(() => {})
    }
    opdater()
    const afmeld = lytTilForgrund(opdater)
    return () => { active = false; afmeld() }
  }, [kostLive, athleteId])
  const weekId = props.enabled === true ? props.currentWeek?.id : undefined
  const { retryState: hentState, retry: hentIgen } = useProgramRetry(latest, athleteId)
  // Ordre 3783: coachen tildeler første program, mens atleten er inde. Et bekræftet tomt program læses igen ved
  // skift til Hjem og i forgrunden (højst én læsning pr. 60 s) med værtens egen læser. Kun atleten selv, ikke offline.
  const programLive = props.enabled === true && props.readOnly !== true && props.coachOwnTraining !== true &&
    typeof props.onRetryProgram === 'function' && props.programLoading !== true && !props.programError &&
    props.offlineSnapshotAt == null && Array.isArray(props.allWeeks) && props.allWeeks.length === 0
  useEffect(() => {
    if (!programLive || !athleteId) return undefined
    let active = true
    const opdater = () => {
      if (active && latest.current.athlete?.id === athleteId && maaLaeseProgram(athleteId)) hentIgen(false).catch(() => {})
    }
    opdater()
    const afmeld = lytTilForgrund(opdater)
    return () => { active = false; afmeld() }
  }, [programLive, athleteId])
  // Ordre 3190: enkel visning (atletens valg under Mig): ugens pas som en ren liste med "Pas lavet" i stedet for Hjems kort.
  // Kun atleten selv med en skriver; coachens forhåndsvisning og egen træning er uændret.
  const enkel = props.enabled === true && !!athleteId && props.readOnly !== true && props.coachOwnTraining !== true &&
    typeof props.onLogSet === 'function' && isEnkelVisning(props.athlete, props.storage)
  // Ordre 3262: om mandagen læses forrige uges pas uden logs én gang (kun læsning); "Pas lavet" bruger ugens skriver.
  const [forrigeUge, setForrigeUge] = useState([])
  const forrigeVal = enkel ? forrigeUgeMandag({ allWeeks: props.allWeeks, currentWeek: props.currentWeek,
    now: typeof props.getNow === 'function' ? props.getNow() : props.now }) : null
  const forrigeId = forrigeVal?.id
  useEffect(() => {
    setForrigeUge([])
    if (!forrigeId) return undefined
    let active = true
    const week = forrigeVal
    ;(props.readForrigeUgeLogs ?? readForrigeUgeLogs)({ athleteId, week }).then(logs => {
      if (active && Array.isArray(logs)) setForrigeUge(pasUdenLogs(week, logs))
    }, () => {})
    return () => { active = false }
  }, [athleteId, forrigeId])
  // Program følger samme valg; det lægges i hukommelsen her, så Program ikke selv læser lageret.
  useEffect(() => { if (props.enabled === true && props.readOnly !== true && props.coachOwnTraining !== true) markerEnkelProgram(athleteId, enkel) },
    [props.enabled, props.readOnly, props.coachOwnTraining, athleteId, enkel])
  // Ordre 4250: appens ikon viser de ulæste coachsvar, samme tal som Hjems besked-linje; 0 rydder det.
  const ikontal = athleteId ? unreadCoachCount(props.messages, athleteId) + unreadVideoCount(athleteId) : null
  const ikonCoach = props.readOnly === true || props.coachOwnTraining === true
  useEffect(() => { if (athleteId) atletIkontal({ tal: ikontal, coach: ikonCoach }) }, [athleteId, ikontal, ikonCoach])
  // Ordre 3245: Program i enkel visning sender atleten til Hjems check-in med samme faneskifter.
  useEffect(() => { if (enkel) markerEnkelHjem(() => latest.current.setTab?.('hjem')) }, [enkel])
  useEffect(() => {
    if (props.enabled !== true) return
    const dispose = subscribeSessionRecordCelebrations(() => latest.current, globalThis,
      receipt => records.current.remember(latest.current, receipt))
    return () => { dispose(); records.current.clear() }
  }, [props.enabled, athleteId, weekId])
  useEffect(() => {
    if (props.enabled !== true || enkel) return
    let active = true
    setLoading(false)
    bridge.current = mountHomeSession(root.current, () => latest.current, {
      onLoadingChange: value => { if (active) setLoading(value) },
    })
    return () => { active = false; bridge.current.dispose(); bridge.current = null }
  }, [props.enabled, enkel])
  useEffect(() => { bridge.current?.update() })
  if (props.enabled !== true) return null
  const ready = typeof props.onLogSet === 'function' && typeof props.setLogInputs === 'function' &&
    typeof props.parsePlannedRpe === 'function'
  const checkinOeverst = Boolean(athleteId) && props.readOnly !== true && props.coachOwnTraining !== true && props.checkinSend !== false &&
    typeof props.onLogSet === 'function' && checkinKanVises(props)
  const beskedTekst = unreadCoachLabel(unreadCoachCount(props.messages, athleteId), unreadVideoCount(athleteId),
    { checkinSvar: unreadAreCheckinReplies(props.messages, athleteId) })
  // Ordre 4278: det åbne check-in fylder hele skærmen ved 390 px; coachens ulæste svar står derfor over det, ikke under folden.
  const nyBeskedOeverst = checkinOeverst && beskedTekst && typeof props.setTab === 'function' ? beskedTekst : null
  return h('div', { 'data-entropi2-home-session': '' },
    // Ordre 2367v: en videoupload, der blev afbrudt af at appen lukkede, står øverst på Hjem, til klippet er sendt
    // igen eller atleten lukker kortet. Også coachens egen træning (samme markør); ikke coachens forhåndsvisning.
    athleteId && props.readOnly !== true &&
      h(AfbrudtVideo, { key: `afbrudt-video-${athleteId}`, athleteId, storage: props.storage }),
    // Ordre 1953: coachens ugevideo øverst på Hjem; kun atleten selv, ikke coachens forhåndsvisning eller egen træning.
    athleteId && props.readOnly !== true && props.coachOwnTraining !== true &&
      h(AtletUgevideo, { key: `ugevideo-${athleteId}`, athleteId, client: props.ugevideoClient }),
    // Ordre 2958: på stævnedagen taster atleten forsøg og sender dem til coachen (meet_results, entered_by athlete).
    athleteId && props.readOnly !== true && props.coachOwnTraining !== true &&
      h(HomeStaevnedag, { key: `staevnedag-${athleteId}`, athlete: props.athlete, storage: props.storage,
        now: typeof props.getNow === 'function' ? props.getNow() : props.now, client: props.staevnedagClient }),
    // Ordre 4408: coachens sendte månedsrapport står som én linje; ét tryk åbner den. Kun atleten selv.
    athleteId && props.readOnly !== true && props.coachOwnTraining !== true &&
      h(AtletRapportLinje, { key: `rapport-${athleteId}`, athleteId, client: props.rapportClient, storage: props.storage,
        ...(props.rapportLaes ? { laes: props.rapportLaes } : {}) }),
    // Ordre 4278: samme linje som Hjems (1669), her over check-in; ét tryk åbner samtalen.
    nyBeskedOeverst && h('button', { key: 'ny-besked-oeverst', type: 'button',
      style: { ...homeStyles.secondary, marginTop: 0, marginBottom: 20, textAlign: 'left', borderColor: farve.amber },
      'data-ny-besked': '', onClick: () => latest.current.setTab?.('beskeder') }, nyBeskedOeverst),
    // Ordre 2974: ugens check-in åbner selv, når ugens sidste pas er klaret eller sprunget over; lukket står det som én linje.
    // Kun atleten selv med Send (ikke coachens forhåndsvisning eller egen træning).
    athleteId && props.readOnly !== true && props.coachOwnTraining !== true && props.checkinSend !== false &&
      typeof props.onLogSet === 'function' && checkinKanVises(props) &&
      h(HomeCheckinAabner, { key: `checkin-aabner-${athleteId}`, ...props }),
    // Ordre 3343: en ny atlet ser samme velkomst i Enkel visning som på Hjem (samme betingelse), uden de trin enkel ikke har.
    enkel && props.athlete?.onboarding_completed_at == null &&
      h(HomeOnboarding, { key: `enkel-onboarding-${athleteId}`, enabled: true, enkel: true, athleteId, firstName: enkelFornavn(props.athlete?.name),
        storage: props.storage, canLogReadiness: typeof props.saveReadiness === 'function' && typeof props.setReadinessInput === 'function',
        canLogWeight: typeof props.logWeight === 'function' && typeof props.setWeightInput === 'function',
        visKost: props.visKost !== false && props.athlete?.kostPakke !== false, todayCard: false }),
    // Ordre 3347: ellers står Hjems påmindelse om ugens check-in (én check-in-linje ad gangen).
    enkel && props.coachOwnTraining !== true && props.readOnly !== true && props.checkinSend !== false && !checkinKanVises(props) &&
      h(EnkelCheckinPaamindelse, { key: `enkel-paamindelse-${athleteId}`, ...props }),
    // Ordre 3190: "Pas lavet" gemmer planens sæt med Dagens pas' skriver; "Ret" åbner passet i Program.
    enkel ? h(EnkelUge, { key: `enkel-${athleteId}`, kunIDag: true, onSeUgen: typeof props.setTab === 'function' ? () => latest.current.setTab('program') : undefined, week: props.currentWeek, exerciseLogs: props.exerciseLogs,
      parsePlannedRpe: props.parsePlannedRpe, forrigeUge, allWeeks: props.allWeeks, getNow: props.getNow, now: props.now,
      // Ordre 4300: top set fremgang over uger fra samme opslag som "Sidst:" (2072); intet nyt opslag.
      topSetHistorik: lastSetsByName,
      ugeLinje: ugeLinje({ ...props, now: props.now ?? props.getNow?.() ?? new Date(), programLoading: props.programLoading === true || hentState?.busy === true,
        programError: props.programError || hentState?.failed === true }),
      beskedTekst: nyBeskedOeverst ? null : beskedTekst,
      ulaest: { beskeder: unreadCoachCount(props.messages, athleteId), videoer: unreadVideoCount(athleteId) },
      messages: props.messages, athleteId,
      onBesked: typeof props.setTab === 'function' ? () => latest.current.setTab('beskeder') : undefined,
      ...(() => { // Ordre 3266
        const nu = props.now ?? props.getNow?.() ?? new Date(), art = homeModel({ ...props, now: nu }).kind
        const kommer = kommerBudskab(props, art, nu)
        return { tomBudskab: tomBudskab(art, props.athlete), kommer: kommer && { ...kommer,
          aabn: kommer.rute && typeof props.setTab === 'function' ? () => {
            if (kommer.ugeId != null) { try { sessionStorage.setItem('entropi-se-ugen-2909', String(kommer.ugeId)) } catch { /* uden signal åbner Program som før */ } }
            latest.current.setTab(kommer.rute) } : undefined } }
      })(),
      // Ordre 3267: samme besked og samme "Hent igen" som Hjem (AthleteHome useProgramRetry).
      ...(() => {
        const indlaeser = props.programLoading === true || hentState?.busy === true
        const fejl = props.programError || hentState?.failed === true
        const offline = props.offlineSnapshotAt != null
        return { tomTekst: indlaeser ? 'Indlæser dit program…' : fejl ? 'Programmet kunne ikke hentes. Tjek din forbindelse og prøv igen.'
          : offline ? 'Opdatér programmet, når du har net, før du registrerer et pas.' : undefined,
          hentIgen: !indlaeser && (fejl || offline) && typeof props.onRetryProgram === 'function' ? () => hentIgen(false) : undefined }
      })(),
      // Ordre 3563: "Pas lavet" venter, til ugens sæt er hentet (ellers skrives planens tal oven i loggede sæt).
      logsHentes: props.exerciseLogsLoading === true && logsHentetUge.current !== props.currentWeek?.id, logsFejl: props.exerciseLogsError === true,
      hentLogsIgen: typeof props.onRetryExerciseLogs === 'function' ? () => latest.current.onRetryExerciseLogs?.() : undefined,
      gem: saet => homeGem(latest.current.onLogSet)(saet),
      skipSet: typeof props.onSkipSet === 'function' ? (...a) => latest.current.onSkipSet?.(...a) : undefined,
      // Ordre 3327: vurderingen efter "Pas lavet" bruger Hjems egen skriver (rateSession ovenfor, homeSessionRating.mjs).
      vurder: typeof latest.current.rateSession === 'function' ? (id, rating, note) => latest.current.rateSession?.(id, rating, note) : undefined,
      onFilmSet: typeof props.onFilmSet === 'function' && (typeof props.onLogSet === 'function' || typeof props.setLogInputs === 'function') ? () => latest.current.onFilmSet() : undefined,
      onRet: typeof props.setTab === 'function' ? sessionId => { sendRetSignal(sessionId); latest.current.setTab('program') } : undefined })
    // The host deliberately removes both write callbacks for its read-only preview.
    // A partially connected writer still receives Home's actionable start error.
    : h(AthleteHome, { ...props, nyBeskedOeverst: Boolean(nyBeskedOeverst), logsHentes: props.exerciseLogsLoading === true && logsHentetUge.current !== props.currentWeek?.id, logsFejl: props.exerciseLogsError === true, sessionRootRef: root, sessionLoading: loading,
      sessionReadOnly: typeof props.onLogSet !== 'function' && typeof props.setLogInputs !== 'function',
      onStartSession: ready ? (sessionId, weekId) => bridge.current?.start(sessionId, weekId) ?? false : undefined }),
    // Ordre 3336: samme "Ny rekord" som fuld Hjem, 3 dage.
    enkel && h(EnkelRekord, { key: `enkel-rekord-${athleteId}`, ...props }),
    // Ordre 3274: vægt og dagsform under ugens pas i Enkel visning.
    enkel && h(EnkelLog, { key: `enkel-log-${athleteId}`, ...props }),
    // Ordre 3289: dagens plan som X af Y måltider og protein, og næste planmåltid med ét tryk (kun kostklient med godkendt plan).
    enkel && props.coachOwnTraining !== true && typeof props.setTab === 'function' && h(EnkelKostHjem, { key: `enkel-kost-${athleteId}`, athleteId, setTab: props.setTab,
      ...enkelKostBasis(props), client: props.u5Client }))
}

// Ordre 1881: læseren giver { templates, failed } eller (ældre form) kun listen.
function warmupAnswer(read) {
  if (Array.isArray(read)) return { templates: read, failed: false }
  return { templates: Array.isArray(read?.templates) ? read.templates : [], failed: read?.failed === true }
}
