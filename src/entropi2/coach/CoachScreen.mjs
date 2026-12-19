import { createElement as h, Fragment, useEffect, useRef, useState } from 'react'
import { s, initials } from '../../dashboardShared.js'
import WeeklyReport, { weeklyReportLines } from './WeeklyReport.mjs'
import { weeklyReportModel, hasWeeklyReportData } from './weeklyReportModel.mjs'
import { kostUgeTekst } from './kostUge4297.mjs'
import CoachAthleteWorkspace from './CoachAthleteWorkspace.mjs'
import { coachAthleteWorkspace } from './coachWorkspaceModel.mjs'
import CoachSessionNotes from './SessionNotesView.mjs'
import { programEndingModel, programEndingLines } from './ProgramEndingView.mjs'
import { programLinesFor } from './CoachProgramsView.mjs'
import AthleteOverview, { flereToggle } from './AthleteOverview.mjs'
import { useSidenSidst } from './sidenSidst.mjs'
import { useFoelgOp } from './foelgOp.mjs'
import { useLaestStatus, checkinSetTekst, kostSetTekst } from './laestStatus.mjs'
import { useKostValg } from './kostValg4424.mjs'
import { useKostVariation } from './kostVariation4425.mjs'
import { CoachTeamRegistrations, teamAthleteLines } from '../tracking/hold/CoachTeam.mjs'
import { coachTeamModel } from './coachTeamModel.mjs'
import { coachHomeModel, openCoachRow } from './coachModel.mjs'
import { videoVenterLinje } from './videoVenter4303.mjs'
import { registrerKoe } from './gemOgNaeste.mjs'
import CoachRadar, { coachRadarEnabled } from './radar/CoachRadar.mjs'
import { u3DataEnabled } from '../u3/flag.mjs'
import { useCoachAttention } from './useCoachAttention.mjs'
import { useKostKlienter } from './useKostKlienter.mjs'
import { useHusstande } from './useHusstande.mjs'
import { activityDay } from '../../dashboard/coachInactive.mjs'
import { alsoLine, ATTENTION_UNAVAILABLE, groupInboxByAthlete, inboxOpenLabel } from './coachAttention.mjs'
import { idagVisible, IDAG_MAX } from './coachIDag.mjs'
import { hentCheckinSignaler, gemCheckinSet, checkinVigtigt, checkinLogTal, checkinTekst } from './checkinSignal.mjs'
import { fletKvitteringer, gemKvitteringDb, gemKvitteringer, hentKvitteringerDb, indlaesKvitteringer, medKvittering } from './smerteKvittering.mjs'
import { adaptCoachState } from './coachModel.mjs'
import { antalOrd } from '../antalOrd.mjs'
import { ulaesteTalPrAtlet } from './ulaesteTal.mjs'
import TeamPatternsView from './TeamPatternsView.mjs'
import { teamAthletes } from './teamPatterns.mjs'
import { attentionFor } from './coachAttentionRead.mjs'
import { u6Enabled } from '../u6/flag.mjs'
import { attentionDraft } from '../u6/coachDraft.mjs'
import { offerCoachDraft } from '../u6/draftHandoff.mjs'
import HeavyWeekLine from '../u6/HeavyWeekLine.mjs'
import { u7Enabled } from '../u7/flag.mjs'
import { beskedRaekker, gemFjernet, indlaesFjernet, medFjernet, udenFjernede, udenFjernedeGrunde } from './coachFjern.mjs'
import { FORTRYD_MS, fortrydDb, gendanFjernet, huskFoer, markerBeskederLaestMedId } from './fortrydFjern4104.mjs'
import { gemVideoKryds, videoerI } from './videoKryds4359.mjs'
import { dayNumbersLine } from '../u7/coachData.mjs'
import { WeekTargetLine, useTargetSync, TargetSyncNotice } from '../u7/CoachWeekTarget.mjs'
import { CoachPushRyd, useCoachPush } from './coachPushVaert.mjs'
import { IndbakkeTalUdgiver, nulstilIndbakkeTal } from './indbakkeTal.mjs'
import { VenterOverblik, venterKategorier, useKostVaegtStille } from './venterOverblik4230.mjs'
import { IndbakkeSvar, kanSvares, svarNoegle } from './indbakkeSvar4254.mjs'
import { erFeedbackSvar, seVedPasset } from './svarTilPas4342.mjs'
import { useCoachVaegt } from './coachVaegt4291.mjs'
import { UgeReviewForside } from './UgeReviewSkaerm4405.mjs'

const button = { minHeight: 52, padding: 16, font: 'inherit', color: '#edeae2',
  background: '#1c1c18', borderWidth: 1, borderStyle: 'solid', borderColor: '#59564c', borderRadius: 12,
  cursor: 'pointer', textAlign: 'left', overflowWrap: 'anywhere' }

// Assembly mounts this component only for coach list/inbox with entropi2 === true.
// The clock is isolated behind the disabled boundary and owns no data reads.
const MONTHS_DA = ['jan.', 'feb.', 'mar.', 'apr.', 'maj', 'jun.', 'jul.', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.']
const coachDay = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? '')); return m ? `${Number(m[3])}. ${MONTHS_DA[Number(m[2]) - 1]}` : 'Ukendt dato' }

export default function CoachScreen(props = {}) {
  if (props.enabled !== true) return null
  return h(ClockedCoach, props)
}
let talCoachId = null
function ClockedCoach(props) {
  const [now, setNow] = useState(() => new Date())
  const [athleteQuery, setAthleteQuery] = useState('')
  const [athletesOpen, setAthletesOpen] = useState(false)
  const [inboxLimit, setInboxLimit] = useState(10)
  // Ordre 4254: hvilken Indbakke-række har svarfeltet åbent, og hvilke rækker er besvaret her (til listen er læst igen).
  const [svarAaben, setSvarAaben] = useState(null)
  const [besvaret, setBesvaret] = useState({})
  // Ordre 4247: tallet hører til én coach; ved log ud og skift af coach tømmes det, så intet gammelt tal vises i menuen.
  // Ordre 4287: kun skift af coach tømmer det; skift af side (Forside til profil) afmonterer skærmen uden at røre ikonet. Log ud genindlæser siden og rydder ikonet i rydVedLogUd.
  useEffect(() => {
    const id = props.session?.user?.id ?? props.readContext?.coachId ?? null
    if (id !== null && talCoachId !== null && talCoachId !== id) nulstilIndbakkeTal()
    if (id !== null) talCoachId = id
  }, [props.session?.user?.id ?? props.readContext?.coachId])
  // Ordre 1711: kvittering for smerte og ømhed gemmes lokalt pr. coach. Ordre 2926: og hos coachen i databasen,
  // så den følger med til en anden enhed; browserens lager er den hurtige visning, indtil databasen har svaret.
  const coachId = props.readContext?.coachId
  const [kvitteringer, setKvitteringer] = useState(() => indlaesKvitteringer(coachId))
  // coachId kendes først, når sessionen er læst; så hentes kvitteringerne for netop den coach.
  useEffect(() => {
    setKvitteringer(indlaesKvitteringer(coachId))
    let active = true
    hentKvitteringerDb(props.notesClient, coachId).then(fraDb => {
      if (!active || !fraDb) return
      setKvitteringer(old => { const next = fletKvitteringer(old, fraDb); gemKvitteringer(coachId, next); return next })
    }, () => {})
    return () => { active = false }
  }, [coachId, props.notesClient])
  // Databasen læses igen lige før skrivningen, så en kvittering fra en anden enhed ikke overskrives.
  const kvitterSmerte = (athleteId, mark) => {
    const next = medKvittering(kvitteringer, athleteId, mark)
    setKvitteringer(next)
    gemKvitteringer(coachId, next)
    hentKvitteringerDb(props.notesClient, coachId)
      .then(fraDb => gemKvitteringDb(props.notesClient, coachId, athleteId, fraDb ? fletKvitteringer(fraDb, next) : next), () => {})
  }
  // Ordre 2969: "Check-in uge NN" i Indbakkens række, når atleten har sendt check-in efter coachens sidste åbning.
  // Ordre 3067: læses også til forsidens Kræver dig i dag. Mangler tabellen, eller fejler læsningen, vises intet.
  const [checkins, setCheckins] = useState({})
  const checkinIds = (props.readContext?.athleteIds ?? []).join(',')
  useEffect(() => {
    let active = true
    hentCheckinSignaler(props.notesClient, coachId, checkinIds ? checkinIds.split(',') : []).then(fundet => { if (active) setCheckins(fundet ?? {}) }, () => {})
    return () => { active = false }
  }, [props.tab, coachId, props.notesClient, checkinIds])
  // Åbnes atleten på Oversigt, uanset vej, er check-in'en set. Andre faner og rækketryk til beskeder markerer intet.
  // Ordre 3430: falsk returværdi og kastet fejl er det samme. Signalet fjernes først, når skrivningen lykkedes, ellers står fejlen.
  const [checkinFejl, setCheckinFejl] = useState(false)
  const checkinSet = props.onCheckinSet ?? (athleteId => {
    if (!checkins[athleteId]) return
    setCheckinFejl(false)
    saetCheckinGemt(() => gemCheckinSet(props.notesClient, coachId, athleteId)).then(ok => {
      if (!ok) { setCheckinFejl(true); return }
      setCheckins(old => { if (!old[athleteId]) return old; const { [athleteId]: _set, ...rest } = old; return rest })
    })
  })
  // Ordre 3914: fjernede notifikationer pr. coach. Beskeder markeres også læst i databasen; check-in bruger checkinSet.
  const [fjernet, setFjernet] = useState(() => indlaesFjernet(coachId))
  useEffect(() => { setFjernet(indlaesFjernet(coachId)) }, [coachId])
  // Ordre 4104: "Fjernet. Fortryd" i 8 sekunder. Alt, der fjernes i samme tryk (rækker, beskeder, check-in), samles i én batch.
  const batchRef = useRef(null)
  const [fortrydBatch, setFortrydBatch] = useState(null)
  const startBatch = () => {
    if (batchRef.current?.samler) return batchRef.current
    const batch = { start: Date.now(), foer: {}, beskeder: [], checkins: {}, samler: true }
    batchRef.current = batch
    setTimeout(() => { batch.samler = false }, 0)
    setFortrydBatch(batch)
    return batch
  }
  useEffect(() => {
    if (!fortrydBatch) return undefined
    const timer = setTimeout(() => setFortrydBatch(null), FORTRYD_MS)
    return () => clearTimeout(timer)
  }, [fortrydBatch])
  // Ordre 4259: når en besked er læst (svar, Fjern) eller åbnet igen (Fortryd), hentes coachens indbakke igen ét sted
  // (Dashboards refreshCoachInbox), så tallet i bjælken, prikken på Beskeder og banneret følger samme læsning.
  const hentIgen = () => { if (typeof props.reloadOverview === 'function') Promise.resolve().then(props.reloadOverview).catch(() => {}) }
  const fjern = rows => {
    const liste = (Array.isArray(rows) ? rows : [rows]).filter(Boolean)
    if (!liste.length) return
    const batch = startBatch()
    for (const [key, value] of Object.entries(huskFoer(fjernet, liste))) if (!(key in batch.foer)) batch.foer[key] = value
    setFjernet(old => { const next = medFjernet(old, liste); gemFjernet(coachId, next); return next })
    // Ordre 4359: videoens × gemmes også i databasen, så den er væk på coachens andre enheder.
    const videoer = videoerI(liste)
    if (videoer.length) { batch.videoer = [...(batch.videoer ?? []), ...videoer]; gemVideoKryds(props.notesClient, videoer) }
    const laest = beskedRaekker(liste).map(row => markerBeskederLaestMedId(props.notesClient, row.athlete.id, row.item.track))
    batch.beskeder.push(...laest)
    if (laest.length) Promise.all(laest).then(hentIgen, hentIgen)
  }
  const fjernCheckinMedFortryd = athleteId => {
    if (checkins[athleteId]) startBatch().checkins[athleteId] = checkins[athleteId]
    checkinSet(athleteId)
  }
  const fortryd = async () => {
    const batch = fortrydBatch
    if (!batch) return
    setFortrydBatch(null)
    setFjernet(old => { const next = gendanFjernet(old, batch.foer); gemFjernet(coachId, next); return next })
    await fortrydDb({ batch, coachId, client: props.notesClient })
    if (batch.beskeder.length) hentIgen()
    if (Object.keys(batch.checkins).length) setCheckins(old => ({ ...old, ...batch.checkins }))
  }
  // Ordre 3933: køen og "åbn række" gives videre til Gem og næste i tråden (kun læsning; ingen skrivning her).
  // Ordre 4151: køen registreres i CoachView ud fra forsidens egne rækker (model.inbox); Dashboards coachPriorityItems er tom i Entropi 2.
  const openProfile = typeof props.openProfile === 'function'
    ? (athlete, tab, ...rest) => { if (tab === 'oversigt' && athlete?.id) checkinSet(athlete.id); return props.openProfile(athlete, tab, ...rest) }
    : props.openProfile
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000)
    return () => clearInterval(timer)
  }, [])
  // U3: L1 for de atleter, forsiden allerede har i sin roster. Gør intet uden flaget.
  const u3 = u3DataEnabled(props.u3Data) && props.tab !== 'inbox'
  // Ordre 2103: kostklienter (kostpakke, intet program) læses én gang pr. dag for de atleter, forsiden viser.
  const kostDay = activityDay(props.today ?? now)
  const kostKlienter = useKostKlienter({ client: props.notesClient, athleteIds: props.readContext?.athleteIds, day: kostDay })
  // Ordre 4191: husstande (familier koblet på hinanden i Kost, Fælles) vises samlet på forsiden.
  // Ordre 4394: coachen kobler kost bag scenen under ⋯; efter et tryk læses husstandene igen.
  const [koblingVersion, setKoblingVersion] = useState(0)
  const husstande = useHusstande({ client: props.notesClient, athleteIds: props.readContext?.athleteIds, version: koblingVersion })
  // Klienten røres først ved tryk (en syntetisk klient må ikke læses under tegning).
  const kostKobling = props.notesClient ? { client: props.notesClient, efter: () => setKoblingVersion(n => n + 1) } : null
  // Ordre 4230: kostatleter (sendt kostuge) uden kost eller vægt i 4 dage. Kun forsiden læser; intet uden kostatleter.
  const kostIds = kostKlienter instanceof Map && props.tab !== 'inbox'
    ? (props.readContext?.athleteIds ?? []).filter(id => kostKlienter.get(id)?.sendtTil) : []
  const kostVaegtStille = useKostVaegtStille({ client: props.notesClient, athleteIds: kostIds, day: kostDay })
  // Ordre 4291: atletkortets vægtlinje fra rigtige vejninger. Én samlet læsning (14 dage) for forsidens atleter;
  // en coachAnalysis givet udefra (prøver) vinder, og læsningen springes så over.
  const coachVaegt = useCoachVaegt({ enabled: props.tab !== 'inbox' && !('coachAnalysis' in props), client: props.notesClient,
    coachId, athleteIds: props.readContext?.athleteIds, day: kostDay })
  // Ordre 3919: har atleten set check-in-svaret og kostugen? Læses som kostklienterne; intet vises uden data.
  const laestStatus = useLaestStatus({ client: props.notesClient, athleteIds: props.readContext?.athleteIds, day: kostDay })
  // Ordre 4424: har atleten valgt næste uges retter, og hvad ønsker atleten? Én linje pr. atlet; intet uden data.
  const kostValg = useKostValg({ client: props.notesClient, athleteIds: props.readContext?.athleteIds, day: kostDay })
  const kostVariation = useKostVariation({ client: props.notesClient, athleteIds: props.readContext?.athleteIds, day: kostDay })
  // Ordre 3921: hvad er nyt pr. atlet siden coachens sidste åbning (ordre 4107: i tabellen, når den findes, ellers i browseren).
  const { set: sidenSidst, forklaring: sidstTekst } = useSidenSidst({ client: props.notesClient, coachId, athleteIds: props.readContext?.athleteIds })
  // Ordre 3929: coachens opfølgning (slukkes med ?coachFollowUp=0). Ordre 4107: i coach_foelg_op_v1, når tabellen findes.
  const foelgOp = useFoelgOp({ coachId, client: props.notesClient, ...(props.coachFollowUpE2 !== undefined ? { enabled: props.coachFollowUpE2 } : {}) })
  // Ordre 4190: coachens push bag én kontakt (fra som standard). Læses én gang pr. coach; forsiden og indbakken deler svaret.
  const coachPush = useCoachPush({ client: props.notesClient, coachId, enabled: props.coachPush !== false && Boolean(props.notesClient) })
  const roster = u3 ? adaptCoachState(props, props.today ?? now) : null
  const attention = useCoachAttention({ enabled: u3 && roster.rosterReady && roster.athletes.length > 0,
    client: props.notesClient, athleteIds: roster ? roster.athletes.map(a => a.id) : [], day: roster?.day })
  // U7: coachens nuværende kostmål dateres, når tabellen findes. Gør intet uden flaget eller tabellen.
  const targetSync = useTargetSync({ enabled: u7Enabled('coachData', props.u7CoachData) && props.tab !== 'inbox', client: props.notesClient,
    targets: props.coachNutrition?.state === 'ready' ? props.coachNutrition.targets : null, day: props.coachNutrition?.day })
  const view = h(CoachView, { ...props, today: props.today ?? now, ...(kostKlienter ? { kostKlienter } : {}), ...(props.husstande === undefined && husstande ? { husstande } : {}), ...(props.kostKobling === undefined && kostKobling ? { kostKobling } : {}), ...(props.laestStatus === undefined && laestStatus ? { laestStatus } : {}), ...(props.kostValg === undefined && kostValg ? { kostValg } : {}), ...(props.kostVariation === undefined && kostVariation ? { kostVariation } : {}), ...(props.sidenSidst === undefined && sidenSidst ? { sidenSidst } : {}), ...(props.sidstForklaring === undefined && sidstTekst ? { sidstForklaring: sidstTekst } : {}), ...(props.foelgOp === undefined && foelgOp ? { foelgOp } : {}),
    ...(props.kostVaegtStille === undefined && kostVaegtStille ? { kostVaegtStille } : {}),
    ...(!('coachAnalysis' in props) && coachVaegt ? { coachAnalysis: coachVaegt } : {}),
    ...(u3 && props.u3Attention === undefined ? { u3Attention: attention } : {}),
    checkinSignaler: props.checkinSignaler ?? checkins, openProfile, onCheckinSet: checkinSet,
    ...(props.coachPush !== false && props.notesClient ? { coachPush } : {}),
    fjernet: props.fjernet ?? fjernet, onFjern: props.onFjern ?? fjern, onFjernCheckin: props.onFjernCheckin ?? fjernCheckinMedFortryd,
    fortryd: props.fortryd !== undefined ? props.fortryd : fortrydBatch ? { onFortryd: fortryd } : null,
    smerteKvittering: props.smerteKvittering ?? kvitteringer, onKvitterSmerte: props.onKvitterSmerte ?? kvitterSmerte,
    athleteQuery: props.athleteQuery ?? athleteQuery,
    onAthleteQueryChange: props.onAthleteQueryChange ?? setAthleteQuery,
    athletesOpen: props.athletesOpen ?? athletesOpen,
    onAthletesOpenChange: props.onAthletesOpenChange ?? setAthletesOpen,
    inboxLimit: props.inboxLimit ?? inboxLimit,
    onShowMoreInbox: props.onShowMoreInbox ?? (() => setInboxLimit(limit => limit + 10)),
    ...(props.tab === 'inbox' && props.notesClient && props.onSvarAaben === undefined ? { svarAaben, onSvarAaben: setSvarAaben, besvaret,
      onSvarSendt: (row, naeste) => { setBesvaret(b => ({ ...b, [svarNoegle(row)]: true })); setSvarAaben(naeste ?? null); hentIgen() },
      // Ordre 4355: "Se ved passet" læser svaret; tallet falder med 1 med det samme og igen efter genindlæsning.
      onSeVedPas: row => seVedPasset({ row, openProfile, onLaest: r => { setBesvaret(b => ({ ...b, [svarNoegle(r)]: true })); setSvarAaben(null) },
        markerLaest: (athleteId, track) => markerBeskederLaestMedId(props.notesClient, athleteId, track) }).then(hentIgen, hentIgen) } : {}) })
  if (props.kunTal === true) return view
  return h(Fragment, null, h(CheckinFejl, { vis: checkinFejl }), targetSync.failed ? h(TargetSyncNotice, { sync: targetSync }) : null, view)
}

// Ordre 3430: true kun når skrivningen svarer true; false og kastet fejl giver begge false.
export async function saetCheckinGemt(gem) {
  try { return (await gem()) === true } catch { return false }
}
export function CheckinFejl({ vis }) {
  return vis ? h('p', { role: 'alert', 'data-coach-checkin-fejl': true }, 'Check-in blev ikke markeret som set. Prøv igen.') : null
}

// Ordre 1547 (1544's fund: grunden blev skåret af ved 390 px). Rækken har plads til cirka 60 tegn på
// 2 linjer. Er navn og grund længere, står hovedet i rækken ("Spørg atleten først"), og resten står i
// folden under den, så hele grunden kan læses uden at stå to gange.
export const GRUND_TO_LINJER = 60
// Ordre 2005a: et trin i ugen viser fem rækker; resten står i en lukket fold under trinnet.
export const STEP_ROWS = 5
// Ordre 2577: videorækken viser løft, kg og reps som ekstra linje, fx "Squat 180 kg × 3". Felter der mangler, udelades.
const VIDEO_LOEFT = { squat: 'Squat', bench: 'Bænkpres', deadlift: 'Dødløft' }
export function videoLoeftTekst(video) {
  const navn = VIDEO_LOEFT[video?.lift]
  if (!navn) return ''
  const kg = Number(video.load_kg), reps = Number(video.reps_count)
  return [navn, video.load_kg != null && Number.isFinite(kg) && kg > 0 ? `${String(kg).replace('.', ',')} kg` : '',
    video.reps_count != null && Number.isFinite(reps) && reps > 0 ? `× ${reps}` : ''].filter(Boolean).join(' ')
}
// Ordre 2533: Indbakkens række viser, hvor længe det har ventet: " · i dag", " · i går" eller " · 3 dage" (kalenderdage til model.day).
export function ventetidTekst(createdAt, day) {
  const made = typeof createdAt === 'string' ? activityDay(createdAt) : null
  if (!made || !day) return ''
  const n = Math.round((Date.parse(day + 'T00:00:00Z') - Date.parse(made + 'T00:00:00Z')) / 86400000)
  return !Number.isFinite(n) || n < 0 ? '' : n === 0 ? ' · i dag' : n === 1 ? ' · i går' : ` · ${n} dage`
}
export const SENDT_FOLD_ATLETER = 10
// Ordre 4280: en pasnote ("Note til Dag 1 · Squat (3 af 5): ...") viser pas og dag i Forsidens række; ellers null.
export const noteRaekkeTekst = item => item?.kind === 'message' && /^(Note til [^:(]+?)\s*(?:\(\d+ af \d+\))?:/.exec(String(item.detail).trim())?.[1]
export function reasonParts(name, reason) {
  const text = String(reason ?? '')
  if (`${name ?? ''} · ${text}`.length <= GRUND_TO_LINJER) return { head: text, rest: null }
  const paren = text.indexOf(' (')
  if (paren > 0 && text.endsWith(')')) return { head: text.slice(0, paren), rest: upperFirst(text.slice(paren + 2, -1)) }
  const colon = text.indexOf(': ')
  if (colon > 0) return { head: text.slice(0, colon), rest: upperFirst(text.slice(colon + 2)) }
  return { head: text, rest: null }
}
const upperFirst = text => text.charAt(0).toLocaleUpperCase('da') + text.slice(1)

// Ordre 4151: kaldes under gengivelsen (CoachView har ingen hooks); kun læsning og et modulfelt i gemOgNaeste, derfor ufarligt at gentage.
export function koeFraForsiden(props, model) {
  return Array.isArray(props?.coachPriorityItems) && props.coachPriorityItems.length ? props.coachPriorityItems
    : (model?.inbox ?? []).map(row => row?.item).filter(Boolean)
}
function registrerKoeFraForsiden(props, model) {
  registrerKoe({ items: koeFraForsiden(props, model), coachId: props.readContext?.coachId, openItem: props.openCoachPriorityItem })
}
export function CoachView(input = {}) {
  if (input.enabled !== true) return null
  const { tab = 'home', today = new Date(), athleteQuery = '', onAthleteQueryChange,
    athletesOpen = false, onAthletesOpenChange, inboxLimit = 10, onShowMoreInbox, ...props } = input
  const model = coachHomeModel(props, today)
  // Ordre 4151: i Entropi 2 er Dashboards coachPriorityItems tom (forsiden læser selv), så køen bag Gem og næste var altid tom og meldte "ingen".
  // Køen er forsidens egne besked- og videorækker (model.inbox, samme rækker som Kræver dig og Coach Briefing). Dashboards kø bruges, hvis den har noget.
  registrerKoeFraForsiden(props, model)
  const inbox = tab === 'inbox'
  const report = inbox ? null : weeklyReportModel(props, today)
  const team = inbox ? null : coachTeamModel({ enabled: true, props, context: model })
  const ending = inbox ? null : programEndingModel(model)
  const reload = typeof props.reloadOverview === 'function' ? props.reloadOverview : null
  const available = typeof props.openProfile === 'function' && typeof props.openCoachPriorityItem === 'function'
  // Ordre 3914 (Marc 12. dec.: "lige nu kan jeg fx ikke FJERNE notifikationer"): ét tryk fjerner en notifikation,
  // "Fjern alle" fjerner listen. Det fjernede står ikke igen efter genindlæsning; kommer der noget nyt, vises det.
  const fjernet = props.fjernet ?? {}
  const kanFjerne = typeof props.onFjern === 'function'
  const fjernCheckin = id => { if (typeof props.onFjernCheckin === 'function' && props.checkinSignaler?.[id]) props.onFjernCheckin(id) }
  const fjernKnap = (key, label, onClick, style) => h('button', { type: 'button', 'data-coach-fjern': key, 'aria-label': label, title: 'Fjern', onClick,
    style: { ...button, minHeight: 44, height: 44, width: 44, padding: 0, textAlign: 'center', fontSize: 20, lineHeight: 1, color: '#b9b4a8', ...style } }, '×')
  // Ordre 3935: begge "Fjern alle" har samme mønster og siger, hvad de fjerner ("Fjern alle i ...").
  const fjernAlle = (onClick, label) => h('button', { type: 'button', 'data-coach-fjern-alle': true, 'aria-label': label, onClick,
    style: { ...button, minHeight: 44, paddingBlock: 8, margin: '0 0 8px' } }, label)
  // U6: ét udkast pr. række. "Skriv" åbner samtalen med udkastet i feltet; coachen retter og sender selv.
  const drafts = !inbox && u6Enabled('drafts', props.u6Drafts)
  const rowAttention = row => model.u3?.attentionState === 'ready' ? attentionFor(props.u3Attention, row.athlete.id, model.day) : null
  const draftFor = row => drafts ? attentionDraft({ row, attention: rowAttention(row),
    weeks: model.calendarReady ? model.plans?.[row.athlete.id] : null, day: model.day }) : null
  // U6 del 3: forslag i tunge uger under rækken, når readiness falder og belastningen stiger.
  const heavyWeek = !inbox && u6Enabled('heavyWeek', props.u6HeavyWeek)
  // U7 del 4: søvn og smerte som tal på rækken og ugens kost mod det mål, der gjaldt. Kun med data.
  const coachData = !inbox && u7Enabled('coachData', props.u7CoachData)
  const dayLine = row => coachData ? dayNumbersLine(rowAttention(row)?.daily, model.day, row.reasons) : null
  const draftBlock = row => {
    const draft = draftFor(row)
    return draft && h('div', { 'data-u6-draft': row.athlete.id, style: { margin: '0 0 12px', paddingInline: 4 } },
      h('p', { style: { margin: '0 0 8px', color: '#b9b4a8' } }, `Udkast: ${draft.text}`),
      h('button', { type: 'button', style: { ...button, minHeight: 48, paddingBlock: 10 }, disabled: !available,
        'aria-label': `Skriv til ${row.athlete.name} med udkastet`,
        onClick: available ? () => { offerCoachDraft(draft); props.openProfile(row.athlete, 'beskeder', 'list') } : undefined }, 'Skriv'))
  }
  // U11: én række pr. opgave (navn · grund). Også-linjen, dagens tal, tung uge, ugens kost og udkastet
  // ligger samlet i en lukket fold under rækken, så tre opgaver ikke fylder hele telefonen.
  // Ordre 1547: grunden står på højst 2 linjer ved 390 px; er den længere, står hele grunden i folden.
  const twoLines = { display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: 2, minWidth: 0, overflow: 'hidden', whiteSpace: 'normal' }
  // Ordre 2926 (2916 fund 3): på den kompakte række står Kvittér synligt i linjen (ét tryk); folden siger kun, hvad den gør.
  const rowDetailParts = (row, medAlso = true, kompakt = false) => {
    const also = medAlso && model.u3 && !inbox && alsoLine(row.reasons), day = dayLine(row)
    const heavy = heavyWeek && rowAttention(row), draft = draftBlock(row)
    const long = reasonParts(row.athlete.name, row.reason).rest
    const kvitter = row.smerte && typeof props.onKvitterSmerte === 'function'
    if (!also && !day && !heavy && !coachData && !draft && !long && !kvitter && !row.ugeGrund) return null
    return [
      long && h('span', { 'data-coach-hel-grund': true, style: { display: 'block', marginTop: 4, color: '#edeae2' } }, long),
      row.ugeGrund && h('span', { 'data-coach-uge-grund': row.athlete.id, style: { display: 'block', marginTop: 4, color: '#edeae2' } }, `Mangler ny uge: ${row.ugeGrund}`),
      also && h('span', { 'data-coach-also': true, style: { display: 'block', marginTop: 4, color: '#b9b4a8' } }, also),
      day && h('span', { 'data-u7-day': row.athlete.id, style: { display: 'block', marginTop: 4, color: '#edeae2' } }, day),
      heavy && h(HeavyWeekLine, { key: `u6-heavy:${row.athlete.id}:${model.day}`, client: props.notesClient,
        athleteId: row.athlete.id, day: model.day, readiness: rowAttention(row).readiness, read: props.u6ReadHeavyWeek }),
      coachData && h(WeekTargetLine, { key: `u7-week:${row.athlete.id}:${model.day}`, client: props.notesClient,
        athleteId: row.athlete.id, day: model.day, read: props.u7ReadWeekNutrition }),
      draft,
      kvitter && kompakt && h('span', { 'data-coach-kvitter-forklaring': row.athlete.id, style: { display: 'block', marginTop: 4, color: '#b9b4a8' } },
        'Kvittér skjuler smerten, til atleten melder en nyere eller højere.'),
      kvitter && !kompakt && h('button', { type: 'button', 'data-coach-kvitter-smerte': row.athlete.id,
        style: { ...button, minHeight: 48, paddingBlock: 10, marginTop: 8 },
        'aria-label': `Kvittér smerte for ${row.athlete.name}`, onClick: () => props.onKvitterSmerte(row.athlete.id, row.smerte) }, 'Kvittér smerte')
    ].filter(Boolean)
  }
  const rowDetails = row => {
    const parts = rowDetailParts(row)
    if (!parts) return null
    const also = model.u3 && !inbox && alsoLine(row.reasons), long = reasonParts(row.athlete.name, row.reason).rest
    return h('details', { 'data-u11-detaljer': row.athlete.id, style: { margin: '0 0 10px', paddingInline: 4 } },
      h('summary', { style: { cursor: 'pointer', minHeight: 44, display: 'flex', alignItems: 'center', color: '#b9b4a8' } },
        arrow, long ? 'Hele grunden' + (also || dayLine(row) || (heavyWeek && rowAttention(row)) || coachData || draftFor(row) || row.ugeGrund ? ' og detaljer' : '') : draftFor(row) ? 'Detaljer og udkast' : 'Detaljer'),
      ...parts)
  }
  // Ordre 2566m: en kompakt række (Kræver dig) er én linje: navn og kort grund (løft fra videoen i samme linje), uden avatar.
  // Detaljerne åbnes med "⋯" yderst i linjen, så fem rækker ikke bliver ti.
  const kvitterSynlig = row => row.smerte && typeof props.onKvitterSmerte === 'function'
  // Ordre 3055: check-in-linjen med smerte og manglende logs; null, når der intet check-in er.
  const checkinFor = id => {
    const signal = props.checkinSignaler?.[id]
    return signal ? checkinVigtigt(signal, checkinLogTal(id, signal, model.calendarReady ? model.plans?.[id] : null, model.logs)) : null
  }
  // Ordre 3977: forsiden bruger samme check-in-tekst som Indbakken ("Check-in uge 50 · smerte 6/10").
  const checkinTekstFor = id => checkinFor(id)?.tekst ?? null
  // Ordre 4392: en video åbner videovisningen (video, kommentar og analyse, svar), ikke et svarfelt i listen.
  const svarbar = (row, kompakt) => inbox && !kompakt && typeof props.onSvarAaben === 'function' && kanSvares(row) && row.item?.kind !== 'video'
  // Ordre 4254: efter Send åbner næste ulæste række (efter den besvarede, ellers den første tilbage).
  const naesteUlaeste = sendt => {
    const tilbage = svarRaekker.filter(r => r.key !== sendt.key), efter = svarRaekker.findIndex(r => r.key === sendt.key)
    return (svarRaekker.slice(efter + 1).find(r => r.key !== sendt.key) ?? tilbage[0])?.key ?? null
  }
  const svarUnder = (row, kompakt) => svarbar(row, kompakt) && erFeedbackSvar(row)
  const svarFelt = row => h(IndbakkeSvar, { key: `svar:${row.key}`, row, client: props.notesClient,
    onAabn: available ? () => openCoachRow(row, props, 'inbox') : undefined,
    // Ordre 4342: atletens svar på feedback fører til passet i Log, hvor "Atletens svar" står.
    onTilPas: available && erFeedbackSvar(row) ? () => { if (typeof props.onSeVedPas === 'function') props.onSeVedPas(row); else seVedPasset({ row, openProfile: props.openProfile }) } : undefined,
    onSendt: sendt => props.onSvarSendt?.(sendt, naesteUlaeste(sendt)) })
  const rowButton = (row, index, plain = false, kompakt = false) => {
    const fjernbar = kanFjerne && (inbox || kompakt)
    const prikker = kompakt && Boolean(rowDetailParts(row, false, true)), notePas = kompakt && noteRaekkeTekst(row.item)
    return h('li', { key: row.key, ...(kompakt || fjernbar ? { style: { position: 'relative' } } : {}) }, h('button', {
    type: 'button', disabled: !available, 'data-coach-action': row.key,
    style: { ...button, width: '100%', marginBlock: kompakt ? 4 : 6, display: 'flex', alignItems: 'center', minHeight: kompakt ? 48 : 56, paddingBlock: kompakt ? 6 : 8,
      ...(kompakt ? { padding: `6px ${(kvitterSynlig(row) ? 140 : prikker ? 52 : 12) + (fjernbar ? 48 : 0)}px 6px 12px`, borderRadius: 10 } : fjernbar ? { paddingRight: 60 } : {}), ...(index === 0 && !inbox ? { borderColor: '#c8923a' } : {}) },
    ...(svarbar(row, kompakt) ? { 'aria-expanded': props.svarAaben === row.key } : {}),
    onClick: svarbar(row, kompakt) ? () => props.onSvarAaben(props.svarAaben === row.key ? null : row.key)
      : available ? () => openCoachRow(row, props, inbox ? 'inbox' : 'list') : undefined },
    !kompakt && h('span', { style: { ...s.avatar, display: 'inline-flex', flex: 'none', marginRight: 12 }, 'aria-hidden': true }, initials(row.athlete.name)),
    h('span', { style: { flex: 1, minWidth: 0 } },
      h('span', { 'data-u11-linje': '', ...(notePas ? { 'data-coach-note-pas': row.athlete.id } : {}), style: notePas ? { ...twoLines, WebkitLineClamp: 1 } : twoLines },
        h('strong', null, row.athlete.name), h('span', { style: { color: '#d9d4c8' } }, ' · ', inbox ? row.reason + ventetidTekst(row.item?.createdAt, model.day) : notePas || reasonParts(row.athlete.name, row.reason).head),
        kompakt && row.item?.kind === 'video' && videoLoeftTekst(row.item.video) && h('span', { style: { color: '#b9b4a8' } }, ' · ',
          h('span', { 'data-coach-video-loeft': row.athlete.id }, videoLoeftTekst(row.item.video)))),
      !kompakt && row.item?.kind === 'video' && videoLoeftTekst(row.item.video) && h('span', { 'data-coach-video-loeft': row.athlete.id,
        style: { display: 'block', color: '#b9b4a8', overflowWrap: 'anywhere' } }, videoLoeftTekst(row.item.video)),
      // Ordre 4252: Indbakkens besked-række viser atletens nyeste ulæste besked (fx noten til et pas), så coachen ser, hvad der venter, før tryk.
      inbox && !kompakt && row.item?.kind === 'message' && typeof row.item.detail === 'string' && row.item.detail.trim() &&
        h('span', { 'data-coach-besked-uddrag': row.athlete.id, style: { ...twoLines, color: '#b9b4a8', overflowWrap: 'anywhere' } }, row.item.detail.trim()))),
    !inbox && !plain && !kompakt && rowDetails(row),
    // Ordre 4254: svarfeltet folder ud i rækken; Åbn atlet fører til samtalen eller Analyse-fanen som før.
    svarbar(row, kompakt) && props.svarAaben === row.key && svarFelt(row),
    // Ordre 3914: krydset står yderst i linjen, til venstre for Kvittér og ⋯. I indbakken fjerner det hele rækken med check-in-linjen.
    fjernbar && fjernKnap(row.key, `Fjern ${row.reason} fra ${row.athlete.name}`,
      () => { props.onFjern(row); if (inbox) fjernCheckin(row.athlete.id) },
      { position: 'absolute', top: kompakt ? 6 : 12, right: kompakt ? (kvitterSynlig(row) ? 140 : prikker ? 48 : 2) : 8 }),
    // Ordre 2566m: Kræver dig-rækkens detaljer åbnes med "⋯" yderst i linjen og står under linjen; lukket fylder de intet.
    kompakt && kvitterSynlig(row) && h('button', { type: 'button', 'data-coach-kvitter-smerte': row.athlete.id, 'data-coach-kvitter-synlig': true,
      style: { ...button, position: 'absolute', top: 4, right: 50, minHeight: 48, height: 48, padding: '0 14px', borderRadius: 10, borderColor: '#c8923a' },
      'aria-label': `Kvittér smerte for ${row.athlete.name}`, onClick: () => props.onKvitterSmerte(row.athlete.id, row.smerte) }, 'Kvittér'),
    // Ordre 2925: "Også:" (fx video venter på feedback) står synligt under linjen, ikke kun bag ⋯.
    kompakt && model.u3 && alsoLine(row.reasons) && h('span', { 'data-coach-also': row.athlete.id,
      style: { display: 'block', margin: '0 12px 4px', color: '#b9b4a8', overflowWrap: 'anywhere' } }, alsoLine(row.reasons)),
    kompakt && (parts => parts && flereToggle(row.athlete.id, row.athlete.name, parts, 'data-u11-detaljer'))(rowDetailParts(row, false, true)),
    // Ordre 2969: ét kort tryk på check-in'en åbner atleten på Oversigt. Ingen ny række og intet tal i tællerne.
    inbox && (text => text && h('button', { type: 'button', 'data-coach-checkin': row.athlete.id, disabled: !available,
      'aria-label': `${text} fra ${row.athlete.name}, åbn Oversigt`, style: { ...button, minHeight: 44, paddingBlock: 8, margin: '0 4px 8px' },
      onClick: available ? () => props.openProfile(row.athlete, 'oversigt', 'inbox') : undefined }, text))(checkinFor(row.athlete.id)?.tekst),
    // Ordre 2925: de øvrige opgaver for atleten i Indbakken er ét tryk væk, uden ⋯.
    inbox && row.andre && h('div', { 'data-coach-inbox-andre': row.athlete.id, style: { display: 'flex', flexWrap: 'wrap', gap: 8, margin: '0 0 8px', paddingInline: 4 } },
      ...row.andre.map(a => h('button', { key: a.key, type: 'button', disabled: !available, 'data-coach-action': a.key,
        'aria-label': `${inboxOpenLabel(a)} fra ${row.athlete.name}`, style: { ...button, minHeight: 44, paddingBlock: 8 },
        // Ordre 4365: står videoen øverst, folder atletens besked ud her som rækken selv (med Se ved passet), ikke i samtalen. Videoer åbner som før.
        ...(svarUnder(a, kompakt) ? { 'aria-expanded': props.svarAaben === a.key } : {}),
        onClick: svarUnder(a, kompakt) ? () => props.onSvarAaben(props.svarAaben === a.key ? null : a.key)
          : available ? () => openCoachRow(a, props, 'inbox') : undefined }, inboxOpenLabel(a)))),
    inbox && row.andre && (a => a && svarFelt(a))(row.andre.find(a => svarUnder(a, kompakt) && props.svarAaben === a.key)))
  }
  // Ordre 2005a: Kræver dit blik på forsiden er nu kun det, der venter på svar (beskeder og videoer), én række pr. atlet.
  // Ordre 3949: beskedrækkernes tal følger samme regel som tråden; en besked med coachsvar efter sig tæller ikke, og rækken forsvinder, når intet er ubesvaret.
  const ubesvaretData = adaptCoachState(props, today)
  const ubesvarede = ubesvaretData.noteSignalEnabled === true || !ubesvaretData.messages.usable ? null
    : ulaesteTalPrAtlet({ messages: ubesvaretData.messages.rows, videos: ubesvaretData.videos.rows })
  const harSvar = new Set((ubesvarede ? ubesvaretData.messages.rows : []).filter(m => m?.sender_role === 'coach').map(m => m.athlete_id))
  const medTal = row => {
    if (!ubesvarede || row.item?.kind !== 'message') return row
    const tal = ubesvarede.perAtlet.get(row.athlete?.id)
    if (!tal && !harSvar.has(row.athlete?.id)) return row
    const n = Math.min(tal?.spor[row.item.track] ?? 0, row.item.count)
    if (n === row.item.count) return row
    return n === 0 ? null : { ...row, item: { ...row.item, count: n },
      reason: `${n} ${antalOrd(n, 'ulæst', 'ulæste')} ${row.item.track === 'teknik' ? antalOrd(n, 'teknikbesked', 'teknikbeskeder') : antalOrd(n, 'besked', 'beskeder')}` }
  }
  const besvaret = props.besvaret ?? {}
  const ubesvaretRaekke = row => !besvaret[svarNoegle(row)]
  const rows = udenFjernede(inbox ? model.inbox : model.waiting, fjernet).map(medTal).filter(Boolean).filter(ubesvaretRaekke)
  const firstRows = rows.slice(0, inbox ? inboxLimit : 3)
  // Ordre 2925: tællerne regner opgaver; visningen samler de viste opgaver i én række pr. atlet.
  const inboxAthletes = inbox ? new Set(rows.map(row => row.athlete?.id)).size : 0
  const raekkeIds = new Set(rows.map(row => row.athlete?.id))
  // Ordre 3055: smerte 5 eller mere først, så lav logning, så resten i dagens orden (sort er stabil).
  const checkinAlene = !inbox ? [] : (model.summaries ?? []).filter(row => row.athlete?.id && !raekkeIds.has(row.athlete.id))
    .map(row => ({ athlete: row.athlete, vigtigt: checkinFor(row.athlete.id) })).filter(row => row.vigtigt)
    .sort((a, b) => a.vigtigt.rang - b.vigtigt.rang).map(({ athlete, vigtigt }) => ({ athlete, text: vigtigt.tekst, sentAt: props.checkinSignaler[athlete.id].sent_at }))
  const shownRows = inbox ? groupInboxByAthlete(firstRows) : firstRows
  const svarRaekker = inbox ? shownRows.flatMap(row => [row, ...(row.andre ?? [])]).filter(kanSvares) : []
  const idagAlle = inbox ? [] : udenFjernede(model.idag, fjernet).map(row => udenFjernedeGrunde(row, fjernet))
  const idagRows = idagVisible(idagAlle)
  // Ordre 3067: et ventende ugentligt check-in kræver coachen i dag. Ordre 3936: også når atleten allerede har en anden række.
  const checkinIdag = inbox ? [] : (model.summaries ?? []).filter(row => row.athlete?.id && checkinTekstFor(row.athlete.id))
    .map(row => ({ athlete: row.athlete, text: checkinTekstFor(row.athlete.id) }))
  // Ordre 4412: de check-ins, Kræver dig i dag viser, pr. atlet og uge; ugereviewet henviser hertil i stedet for at gentage smerten.
  const checkinOvenfor = Object.fromEntries(checkinIdag.map(({ athlete }) => [athlete.id, { uge: props.checkinSignaler[athlete.id].week_start }]))
  // Ordre 2491: med 15 atleter kræver flere end 5 coachen. Resten står i en lukket fold i samme liste, så ingen atlet kun findes bag Coach Briefing.
  const idagRest = idagAlle.slice(IDAG_MAX)
  // Ordre 4230: ét samlet overblik over det, der venter (alle besked- og videorækker, check-in med smerte, kost uden log i 4 dage).
  const venter = inbox ? [] : venterKategorier({ rows: udenFjernede(model.inbox, fjernet).map(medTal).filter(Boolean),
    athletes: model.athletes, checkinSignaler: props.checkinSignaler, stille: props.kostVaegtStille, day: model.day, vist: idagRows.map(row => row.key) })
  // Ordre 4190: det, der er åbent for coachen lige nu; falder tallet (Fjern, Læst), ryddes push-tælleren på telefonen.
  const pushKort = props.coachPush && typeof props.coachPush === 'object' && props.notesClient ? props.coachPush : null
  const aabne = inbox ? rows.length + checkinAlene.length : idagAlle.length + checkinIdag.length
  // Ordre 4242: menuens og ikonets tal er indbakkens åbne opgaver ("N opgaver i alt"), på begge faner og kun når data er læst.
  const indbakkeTal = (inbox ? rows : udenFjernede(model.inbox, fjernet).map(medTal).filter(Boolean).filter(ubesvaretRaekke)).length
  const talKlar = !ubesvaretData.isLoading && ubesvaretData.messages.usable === true && ubesvaretData.videos.usable === true
  // Ordre 4247: på andre skærme regnes tallet uden at tegne forsiden, så menuen og ikonet er rigtige lige efter login.
  if (props.kunTal === true) return h(Fragment, null, h(IndbakkeTalUdgiver, { tal: indbakkeTal, klar: talKlar }),
    pushKort && h(CoachPushRyd, { setup: pushKort.setup, aabne: talKlar ? indbakkeTal : null }))
  // Marc 3. nov.: keep it simple. Kun det vigtigste staar aabent; resten er foldet ind.
  const fold = { marginBlock: 16, borderTop: '1px solid #414139', paddingTop: 8 }
  const foldSummary = { cursor: 'pointer', minHeight: 48, display: 'flex', alignItems: 'center', minWidth: 0, overflowWrap: 'anywhere' }
  const foldHeading = { display: 'inline', fontSize: 20, margin: 0 }
  // Foldene viser en tydelig pil, saa man ser, at de kan aabnes.
  const arrow = h('span', { 'aria-hidden': true, style: { marginRight: 10, color: '#d8b16b' } }, '▸')
  // U11: en gruppe uden indhold vises ikke (kontrolfund 5).
  const group = (key, title, children) => children.some(Boolean) && h('details', { key, 'aria-label': title,
    'data-u11-gruppe': key, 'data-u11-top': key, style: fold },
  h('summary', { style: foldSummary }, arrow, h('h2', { style: foldHeading }, title)),
  h('div', { style: { paddingLeft: 12 } }, ...children))
  // Ordre 1692 (Marc 16. nov.: "pas på at det ikke er gentagelser på siderne"): hver atlet står kun i Kræver dit blik
  // og i Dine atleter. Det, der før stod under navn i Holdoverblik, Ugerapport, Kost, Programmer og Atletkort,
  // ligger nu i én lukket fold "Flere tal" under atletens række, uden navnet gentaget.
  const detailsFor = athlete => {
    const reportRow = report?.ready ? report.rows.find(r => r.athlete.id === athlete.id) : null
    const startDay = typeof athlete.created_at === 'string' ? activityDay(athlete.created_at) : undefined
    const kost = model.nutritionState === 'ready' && model.nutrition.get(athlete.id)?.text
    const summary = model.summaries.find(row => row.athlete.id === athlete.id)
    // Ordre 4302 (Marc 15. dec.: "især når den samme ting opstår 2 gange"): står atletkortets kostlinje fra 4297
    // under vægtlinjen, er den det ene sted for kostdagene; holdets og ugerapportens kostdagslinjer udelades her.
    const kostEtSted = Boolean(summary && kostUgeTekst(props, athlete, model.day))
    const reportLines = reportRow && hasWeeklyReportData(reportRow) ? weeklyReportLines(reportRow, { startDay, day: report.day }, { utenKostdage: kostEtSted }) : []
    const lines = [
      ...(team ? teamAthleteLines(team, athlete.id, startDay, { utenKost: kostEtSted }) : []), ...reportLines,
      kost && h('p', { key: 'kost', 'data-coach-nutrition': athlete.id }, kost),
      ...[checkinSetTekst(props.laestStatus?.[athlete.id]), kostSetTekst(props.laestStatus?.[athlete.id])].filter(Boolean)
        .map((text, i) => h('p', { key: `laest${i}`, 'data-coach-laest': athlete.id }, text)),
      ...programLinesFor(model, athlete.id), ...(ending ? programEndingLines(ending, athlete.id, props.openProfile) : []),
    ]
    const workspace = summary && h(CoachAthleteWorkspace, { key: `${props.readContext?.coachId}:${athlete.id}:${model.day}`,
      athlete, data: coachAthleteWorkspace(props, model, athlete, report), client: props.notesClient, u3: u3DataEnabled(props.u3Data),
      utenNavn: true, videoOverFold: true, onOpen: typeof props.openProfile === 'function' ? () => props.openProfile(athlete, 'program', 'list') : undefined,
      // Ordre 4303: atletkortets videolinje åbner samme svarvej som videorækken i Kræver dig.
      onOpenVideo: available ? row => openCoachRow(row, props, 'list') : undefined })
    return [...lines, workspace]
  }
  const calm = model.complete && model.state !== 'empty' && !model.isLoading && !model.hasError
  const status = model.hasError ? h('p', { role: 'alert' }, 'Nogle data kunne ikke hentes. Overblikket er ufuldstændigt. ',
    reload && h('button', { type: 'button', style: button, disabled: model.isLoading, onClick: reload }, 'Prøv igen')) :
    model.isLoading ? h('p', { role: 'status' }, 'Opdaterer overblikket…') :
      model.state === 'empty' ? h('p', { role: 'status' }, 'Ingen synlige atleter.') :
        !model.complete && h('p', { role: 'status' }, 'Overblikket skal opdateres. ',
          reload && h('button', { type: 'button', style: button, onClick: reload }, 'Opdater overblikket'))
  // Ordre 2005a: ét trin i ugen. Rækkerne åbner atletens program med ét tryk; Sendt har ingen detaljer under sig.
  // Ordre 2502: Sendt står foldet helt (kun overskrift med antal) ved over SENDT_FOLD_ATLETER atleter.
  const step = (key, title, list, empty, plain = false, foldAll = false) => h('section', { 'aria-label': title, 'data-coach-uge': key },
    h('h2', null, title, list.length > 0 && h('span', { style: { color: '#b9b4a8', fontWeight: 400 } }, ` (${list.length})`)),
    foldAll && list.length > 0 ? h('details', { 'data-coach-fold': `${key}-helt`, style: fold },
      h('summary', { style: foldSummary }, arrow, 'Vis alle'),
      h('ul', { style: { listStyle: 'none', padding: 0 } }, ...list.map(row => rowButton(row, -1, plain)))) :
    list.length ? h('ul', { style: { listStyle: 'none', padding: 0 } }, ...list.slice(0, STEP_ROWS).map(row => rowButton(row, -1, plain))) :
      model.uge.ready && calm && h('p', { style: { color: '#b9b4a8' } }, empty),
    !foldAll && list.length > STEP_ROWS && h('details', { 'data-coach-fold': `${key}-resten`, style: fold },
      h('summary', { style: foldSummary }, arrow, `Vis resten (${list.length - STEP_ROWS})`),
      h('ul', { style: { listStyle: 'none', padding: 0 } }, ...list.slice(STEP_ROWS).map(row => rowButton(row, -1, plain)))))
  const more = children => children.some(Boolean) && h('details', { 'aria-label': 'Mere', 'data-coach-fold': 'mere', style: fold },
    h('summary', { style: foldSummary }, arrow, h('h2', { style: foldHeading }, 'Mere')),
    h('div', { style: { paddingLeft: 12 } }, ...children))
  return h('main', { 'data-entropi2-coach': true, style: { boxSizing: 'border-box',
    maxWidth: 900, marginInline: 'auto', padding: 20, background: '#141410', color: '#edeae2',
    fontFamily: s.wrap.fontFamily, lineHeight: 1.5, overflowWrap: 'anywhere' } },
    h('style', null, '[data-entropi2-coach] :is(button,summary,input):focus-visible{outline:3px solid #f1cf7b;outline-offset:3px}'),
    // Ordre 1544 (Marc 16. nov.: "pas på at det ikke er gentagelser på siderne"): Overblik og Indbakke stod
    // både her og i menuen (Forside og Coach Briefing). Menuen bærer dem nu alene. På forsiden står
    // Kræver dit blik øverst uden en overskrift over sig; indbakken beholder sin.
    h('p', { style: { marginTop: 0, marginBottom: 0, color: '#b9b4a8' } }, `Coach · ${coachDay(model.day)}`),
    // Ordre 4104: kort linje efter Fjern og Fjern alle; Fortryd giver de fjernede notifikationer tilbage.
    props.fortryd && typeof props.fortryd.onFortryd === 'function' && h('p', { role: 'status', 'data-coach-fortryd': true,
      style: { display: 'flex', alignItems: 'center', gap: 12, margin: '8px 0', padding: '4px 4px 4px 12px', border: '1px solid #3a3a2e', borderRadius: 10, background: '#1c1c16' } },
      'Fjernet.', h('button', { type: 'button', 'data-coach-fortryd-knap': true, onClick: props.fortryd.onFortryd,
        style: { ...button, minHeight: 44, paddingBlock: 8, margin: 0 } }, 'Fortryd')),
    inbox && h('h1', { style: { fontFamily: 'Georgia, serif', fontSize: 36, lineHeight: 1.15 } }, 'Indbakke'),
    // Ordre 4201: siger, hvad coachen kan gøre, ikke hvad der mangler i appen.
    !available && h('p', { role: 'alert' }, 'Rækkerne kan ikke åbnes lige nu. Genindlæs siden.'),
    inbox ? h('section', { 'aria-label': 'Ulæste beskeder og indsendelser' },
      h('h2', null, 'Venter på dig'),
      status,
      rows.length > 0 && h('p', null, `${rows.length} ${rows.length === 1 ? 'opgave' : 'opgaver'} i alt`),
      // Ordre 2895 (2892 fund 4): forsiden tæller atleter, indbakken opgaver; når de adskiller sig, siger indbakken det.
      inboxAthletes < rows.length && h('p', { 'data-coach-inbox-atleter': true }, `Fra ${inboxAthletes} ${inboxAthletes === 1 ? 'atlet' : 'atleter'}.`),
      // Ordre 4201: "1 af 1" under "1 opgave i alt" sagde det samme to gange; tællingen står kun, når der er flere end vist.
      firstRows.length < rows.length && h('p', { 'aria-live': 'polite', 'data-coach-inbox-count': true }, `${firstRows.length} af ${rows.length}`),
      kanFjerne && (rows.length > 0 || checkinAlene.length > 0) && fjernAlle(() => {
        props.onFjern(rows)
        new Set([...rows.map(row => row.athlete?.id), ...checkinAlene.map(row => row.athlete.id)]).forEach(fjernCheckin)
      }, 'Fjern alle i indbakken'),
      rows.length ? h('ul', { style: { listStyle: 'none', padding: 0 } }, ...shownRows.map((row, index) => rowButton(row, index))) :
        calm && !checkinAlene.length && h('p', null, 'Intet venter på dig lige nu.'),
      // Ordre 3004 (Marc 6. dec.): en atlet, der kun har sendt check-in, får sin egen række i Indbakken: navn · Check-in uge NN · ventetid.
      // Ét tryk åbner Oversigt (samme markør som linjen under en eksisterende række). Rækken tæller ikke i "N opgaver i alt".
      checkinAlene.length > 0 && h('ul', { 'data-coach-checkin-alene': true, style: { listStyle: 'none', padding: 0 } }, ...checkinAlene.map(({ athlete, text, sentAt }) =>
        h('li', { key: `checkin:${athlete.id}`, style: { position: 'relative' } }, h('button', { type: 'button', 'data-coach-checkin': athlete.id, 'data-coach-checkin-raekke': true, disabled: !available,
          'aria-label': `${text} fra ${athlete.name}, åbn Oversigt`, style: { ...button, width: '100%', marginBlock: 6, display: 'flex', alignItems: 'center', minHeight: 56, paddingBlock: 8, ...(kanFjerne ? { paddingRight: 60 } : {}) },
          onClick: available ? () => props.openProfile(athlete, 'oversigt', 'inbox') : undefined },
        h('span', { style: { ...s.avatar, display: 'inline-flex', flex: 'none', marginRight: 12 }, 'aria-hidden': true }, initials(athlete.name)),
        h('span', { style: { flex: 1, minWidth: 0 } }, h('span', { 'data-u11-linje': '', style: twoLines },
          h('strong', null, athlete.name), h('span', { style: { color: '#d9d4c8' } }, ' · ', text, ventetidTekst(sentAt, model.day))))),
        kanFjerne && fjernKnap(`checkin-${athlete.id}`, `Fjern ${text} fra ${athlete.name}`, () => fjernCheckin(athlete.id),
          { position: 'absolute', top: 12, right: 8 })))),
      firstRows.length < rows.length && h('button', { type: 'button', style: button,
        disabled: typeof onShowMoreInbox !== 'function', onClick: onShowMoreInbox }, 'Vis 10 flere')) :
      // Ordre 2005a (Marc 20. nov.: "husk jeg er pt den eneste træner, kan vi arbejde på at optimere mit orkflow"):
      // forsiden følger ugen. Check-in og ny uge sker i Claude-chatten; her står, hvem der mangler en ny uge,
      // hvad der venter på svar, og hvad der er sendt, hver række med ét tryk ind.
      h('div', { 'data-coach-uge': 'uge' },
        // Ordre 1547 (1544's fund): tom liste siger kun den rolige sætning, ikke "0 opgaver i alt".
        // Ordre 1707: "Vis resten (n)" bærer tallet over tre; indbakken beholder sit tal.
        // Ordre 2417: én liste øverst, højst 5 rækker, hasteste først (smerte, ingen log i 3 dage, svar der venter, programuge der slutter).
        // Ordre 4405 (Marc 18. dec.: "Ugentlig review ét sted"): én linje "Klar til review (N)" øverst; tryk åbner listen og
        // derfra én atlet på én skærm med "Markér som set" og "Næste atlet". Data og set er 4404's læser.
        !inbox && model.rosterReady && props.notesClient && h(UgeReviewForside, { client: props.notesClient, coachId: props.readContext?.coachId, athletes: model.athletes, today: model.day, button, openProfile: props.openProfile,
          checkinOvenfor, onCheckinSet: props.onCheckinSet }),
        h('section', { 'aria-label': 'Atleter der kræver handling', 'data-u11-top': 'opgaver', 'data-coach-uge': 'venter', 'data-coach-idag': true },
          h('h2', null, 'Kræver dig i dag'),
          status,
          h(VenterOverblik, { kategorier: venter, disabled: !available, button,
            onRow: row => openCoachRow(row, props, 'list'), onProfile: (athlete, tab) => props.openProfile(athlete, tab, 'forside') }),
          // Ordre 2921: én kort linje om i går, så coachen ikke åbner hver profil for at se, hvem der trænede.
          kanFjerne && (idagAlle.length > 0 || checkinIdag.length > 0) && fjernAlle(() => {
            props.onFjern(idagAlle)
            checkinIdag.forEach(row => fjernCheckin(row.athlete.id))
          }, 'Fjern alle i Kræver dig i dag'),
          model.traenede && h('p', { 'data-coach-traenede': model.traenede.count, style: { margin: '0 0 8px', color: '#b9b4a8', overflowWrap: 'anywhere' } }, model.traenede.text),
          idagRows.length ? h('ul', { style: { listStyle: 'none', padding: 0, margin: 0 } }, ...idagRows.map((row, index) => rowButton(row, index, true, true))) :
            calm && !checkinIdag.length && h('p', { 'data-coach-idag-tom': true }, 'Ingen kræver dig i dag.'),
          checkinIdag.length > 0 && h('ul', { 'data-coach-checkin-idag': true, style: { listStyle: 'none', padding: 0, margin: 0 } }, ...checkinIdag.map(({ athlete, text }) =>
            h('li', { key: athlete.id }, h('span', { style: { display: 'flex', alignItems: 'center', gap: 8, margin: '4px 4px 8px' } },
              h('button', { type: 'button', 'data-coach-checkin': athlete.id, disabled: !available,
                'aria-label': `${text} fra ${athlete.name}, åbn Oversigt`, style: { ...button, minHeight: 44, paddingBlock: 8, display: 'block' },
                onClick: available ? () => props.openProfile(athlete, 'oversigt', 'forside') : undefined },
                h('strong', null, athlete.name), ' · ', text),
              kanFjerne && fjernKnap(`checkin-${athlete.id}`, `Fjern ${text} fra ${athlete.name}`, () => fjernCheckin(athlete.id), { flex: 'none' }))))),
          idagRest.length > 0 && h('details', { 'data-coach-fold': 'idag-resten', style: fold },
            h('summary', { style: foldSummary }, arrow, `Vis alle (${idagRows.length + idagRest.length})`),
            h('ul', { style: { listStyle: 'none', padding: 0, margin: 0 } }, ...idagRest.map(row => rowButton(row, -1, true, true))))),
        // Ordre 2566m (Marc 29. nov.: "jeg savner at møde en konkret forside"): efter Kræver dig kommer søgning og atletlisten.
        // Mangler ny uge og Sendt er foldet ind længere nede i Ugen.
        !inbox && model.rosterReady && h('section', { 'aria-label': 'Dine atleter', 'data-u11-top': 'atleter', style: { marginTop: 8 } },
          model.athletes.length > 0 && h('h2', { style: { fontSize: 20, margin: '16px 0 8px' } }, `Dine atleter (${model.athletes.length})`),
          model.athletes.length > 0 && h(AthleteOverview, { context: model, openProfile: props.openProfile, details: detailsFor,
            // Ordre 4309: mærket "Video venter" står i atletens række uden ⋯; samme videorækker og samme svarvej som atletkortet (4303).
            video: athlete => videoVenterLinje(model.inbox, athlete.id), onOpenVideo: available ? row => openCoachRow(row, props, 'list') : undefined,
            // Ordre 4374: "Fremgang" (4366's top set og e1RM) på hvert atletkort, hentet først ved tryk.
            fremgang: true,
            // Ordre 4408: "Månedsrapport" med coachens kommentar, sendt som øjebliksbillede til atleten (ingen push).
            rapport: props.maanedsRapport !== undefined ? props.maanedsRapport : props.notesClient ? { client: props.notesClient, today: props.today } : null,
            laest: props.laestStatus, kostValg: props.kostValg ?? null, kostVariation: props.kostVariation ?? null, sidst: props.sidenSidst, sidstForklaring: props.sidstForklaring, foelgOp: props.foelgOp, husstande: props.husstande ?? null, kostKobling: props.kostKobling ?? null, query: athleteQuery, onQueryChange: onAthleteQueryChange }),
          // Ordre 2005a: ny atlet havde ingen knap ved 1280 px (kun i mobilmenuen). Samme modal, som menuen åbner.
          typeof props.onNyAtlet === 'function' && h('button', { type: 'button', 'data-coach-ny-atlet': true,
            style: { ...button, minHeight: 48, paddingBlock: 10, marginTop: 8 }, onClick: props.onNyAtlet }, '+ Ny atlet')),
        model.state !== 'empty' && h('details', { 'aria-label': 'Ugen', 'data-coach-fold': 'ugen', style: fold },
          h('summary', { style: foldSummary }, arrow, h('h2', { style: foldHeading }, `Ugen · ny uge ${model.uge.nyUge.length} · sendt ${model.uge.sendt.length}`)),
          step('ny-uge', 'Mangler ny uge', model.uge.nyUge, 'Alle har en uge i appen.'),
          step('sendt', 'Sendt', model.uge.sendt, 'Ingen uge sendt til denne uge endnu.', true, model.athletes.length > SENDT_FOLD_ATLETER))),
    !inbox && coachRadarEnabled(props.coachRadarEnabled) && h(CoachRadar, { enabled: true, source: props, context: model }),
    !inbox && (model.nutritionState === 'error' || model.nutritionState === 'partial') && h('details', {
      'aria-label': 'Kostoverblik', 'data-coach-fold': 'kost', 'data-coach-nutrition-state': model.nutritionState, open: true, style: fold },
      h('summary', { style: foldSummary }, arrow, h('h2', { style: foldHeading }, 'Kost')),
      h('p', { role: 'alert' }, model.nutritionState === 'error'
        ? 'Kostdata kunne ikke hentes. Overblikket viser ikke kost lige nu.'
        : 'Kostdata er ufuldstændige. Overblikket viser ikke kost lige nu.'),
      model.nutritionTimedOut && !model.nutritionReloading && h('p', { role: 'alert' }, 'Det tog for lang tid at hente kost. Prøv igen om lidt.'),
      model.nutritionReload && h('button', { type: 'button', style: button, disabled: model.nutritionReloading,
        'aria-busy': model.nutritionReloading, onClick: model.nutritionReload }, model.nutritionReloading ? 'Henter' : 'Hent kost igen')),
    // U11: det, der hører sammen, under én overskrift. Grupperne er lukkede.
    inbox ? model.rosterReady && h('details', { 'aria-label': 'Alle samtaler', 'data-coach-fold': 'samtaler', style: fold },
      h('summary', { style: foldSummary }, arrow, h('h2', { style: foldHeading }, `Alle samtaler (${model.athletes.length})`)),
      ...model.athletes.map(a => h('button', { key: a.id, type: 'button', style: { ...button, margin: 4 },
        disabled: !available, onClick: available ? () => props.openProfile(a, 'beskeder', 'inbox') : undefined }, a.name))) :
      // Ordre 2005a: det, der overlapper check-in i chatten eller ikke bruges i ugen, er foldet ind under Mere.
      // Intet er slettet, og ingen data er rørt.
      more([
        model.signals.length > 0 && h('section', { key: 'signaler', 'aria-label': 'Signaler fra appen', 'data-coach-signaler': true },
          h('h2', { style: { ...foldHeading, display: 'block', marginTop: 8 } }, `Signaler fra appen (${model.signals.length})`),
          h('p', { style: { color: '#b9b4a8', margin: '4px 0 0' } }, 'Log, smerte, readiness og kost. Tages i check-in i chatten.'),
          h('ul', { style: { listStyle: 'none', padding: 0 } }, ...model.signals.map(row => rowButton(row, -1)))),
        model.u3?.attentionState === 'unavailable' && h('p', { key: 'u3', role: 'status', 'data-u3-attention-unavailable': true }, ATTENTION_UNAVAILABLE),
        group('hold', 'Holdet', [
          team && h('details', { 'aria-label': 'Holdoverblik', 'data-coach-fold': 'hold', style: fold },
            h('summary', { style: foldSummary }, arrow, h('h2', { style: foldHeading }, 'Holdoverblik')),
            h(CoachTeamRegistrations, { enabled: true, model: team, utenAtleter: true })),
          // U3 afsnit 3: "Holdet samlet" uden navne. Læser først, når folden åbnes.
          u3DataEnabled(props.u3Data) && props.notesClient && model.rosterReady && h(TeamPatternsView, {
            client: props.notesClient, day: model.day, athletes: teamAthletes(model.athletes, model.day),
            targets: new Map(model.athletes.map(a => [a.id, props.coachNutrition?.targets?.find?.(t => t?.athlete_id === a.id)?.protein_target ?? a.protein_target])),
            foldProps: { 'aria-label': 'Holdet samlet', 'data-coach-fold': 'holdet-samlet', style: fold },
            summary: h('summary', { style: foldSummary }, arrow, h('h2', { style: foldHeading }, 'Holdet samlet')) }),
          report.ready && report.rows.some(hasWeeklyReportData) && h('details', {
            'aria-label': 'Ugerapport', 'data-coach-fold': 'ugerapport', style: fold },
            h('summary', { style: foldSummary }, arrow, h('h2', { style: foldHeading }, 'Ugerapport')),
            h(WeeklyReport, { ...props, today, utenAtleter: true })),
          model.nutritionState === 'ready' && model.kostvane && h('details', { 'aria-label': 'Kostoverblik', 'data-coach-fold': 'kost', style: fold },
            h('summary', { style: foldSummary }, arrow, h('h2', { style: foldHeading },
              `Kost · ${model.kostvane.medMaal} af ${model.kostvane.aktive} logger 4+ dage`)),
            h('p', { 'data-coach-kostvane': '' },
              `De seneste 7 dage har ${model.kostvane.medMaal} af ${model.kostvane.aktive} atleter logget mad mindst ${model.kostvane.maal} dage. `
              + `${model.kostvane.lidt} har logget 1 til ${model.kostvane.maal - 1} dage, og ${model.kostvane.ingen} har ikke logget.`)),
        ]),
        group('programmer', 'Programmer og noter', [
          model.rosterReady && model.athletes.length > 0 && h('details', {
            'aria-label': 'Noter fra passene', 'data-coach-fold': 'noter', style: fold },
            h('summary', { style: foldSummary }, arrow, h('h2', { style: foldHeading }, 'Noter fra passene · Vælg atlet')),
            h(CoachSessionNotes, { source: props, context: model })),
        ])]),
    // Ordre 4190: Indstillinger er en lukket fold nederst på forsiden med push-kontakten (fra som standard).
    h(IndbakkeTalUdgiver, { tal: indbakkeTal, klar: talKlar }),
    pushKort && h(CoachPushRyd, { setup: pushKort.setup, aabne: talKlar ? indbakkeTal : null }),
    !inbox && pushKort && h(IndstillingerFold, { client: props.notesClient, coachId: props.readContext?.coachId, setup: pushKort.setup, onSetup: pushKort.setSetup,
      styles: { fold, foldSummary, foldHeading }, arrow }))
}

// Ordre 4190: folden er lukket som standard, og kortet (CoachPushKort.mjs) hentes først, når den åbnes, så coachens chunk ikke vokser.
export function IndstillingerFold({ client, coachId, setup, onSetup, styles, arrow }) {
  const [Kort, setKort] = useState(null)
  const [fejl, setFejl] = useState(false)
  const hent = () => { if (Kort) return; import('./CoachPushKort.mjs').then(m => setKort(() => m.default), () => setFejl(true)) }
  return h('details', { 'aria-label': 'Indstillinger', 'data-coach-fold': 'indstillinger', style: styles.fold, onToggle: event => { if (event.target?.open) hent() } },
    h('summary', { style: styles.foldSummary, onClick: hent }, arrow, h('h2', { style: styles.foldHeading }, 'Indstillinger')),
    Kort ? h(Kort, { client, coachId, setup, onSetup })
      : h('p', { role: fejl ? 'alert' : 'status', 'data-coach-push': fejl ? 'error' : 'loading', style: { color: '#b9b4a8', paddingInline: 4 } },
        fejl ? 'Indstillingerne kunne ikke hentes. Prøv igen om lidt.' : 'Henter indstillinger…'))
}
