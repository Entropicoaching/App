import { antalOrd } from '../antalOrd.mjs'
import { noterAabnet, noterVideoRetur } from './gemOgNaeste.mjs'
import { messageText } from '../conversation/conversationModel.mjs'
import { buildProgramOverblik } from '../../programOverblik.mjs'
import { activityDay } from '../../dashboard/coachInactive.mjs'
import { coachAthleteList } from './athleteListModel.mjs'
import { coachNutritionLines, coachPlanEntries, kostvaneTal } from './coachNutrition.mjs'
import { u3DataEnabled } from '../u3/flag.mjs'
import { attentionCandidates } from './coachAttention.mjs'
import { attentionFor } from './coachAttentionRead.mjs'
import { erKostKlient, kostMangler } from './kostKlienter.mjs'
import { kostugeManglerCoach } from '../kostplan/atlet/nyKostuge.mjs'
import { inactiveTraining } from '../../dashboard/coachInactive.mjs'
import { VIDEO_VENTER } from './videoVenter4303.mjs'
import { idagCandidates, idagRow, idagOrder } from './coachIDag.mjs'
import { traenedeIGaar } from './hvemTraenede2921.mjs'

export const DEFAULT_ENTROPI2_COACH = false
// Ordre 2103/2113: coachens kostopslag lægger kun runtime-felter på atletkopien; intet gemmes.
const kostFelter = (kost, id) => {
  const info = kost instanceof Map ? kost.get(id) : null
  if (!info) return {}
  return { ...(info.sendtTil ? { kostPakke: true, kostSendtTil: info.sendtTil, ...(Array.isArray(info.godkendte) ? { kostGodkendte: info.godkendte } : {}) } : {}), ...(info.kladde ? { kostKladde: true } : {}) }
}
const own = (o, k) => Object.prototype.hasOwnProperty.call(o || {}, k)
const ordinal = day => Date.parse(day + 'T00:00:00Z') / 86400000
// Ordre 2596: en række i Indbakken står efter og viser alderen på den ældste ulæste besked i sporet, ikke den nyeste.
const oldestUnread = (rows, athleteId, track) => (Array.isArray(rows) ? rows : [])
  .filter(m => m?.athlete_id === athleteId && m.sender_role === 'athlete' && !m.read_by_coach && ((m.category || 'besked') === 'teknik' ? 'teknik' : 'besked') === track
    && Number.isFinite(Date.parse(m.created_at)))
  .map(m => m.created_at).sort((x, y) => Date.parse(x) - Date.parse(y))[0]
// Ordre 3433 (F7): forhåndsteksten under ulæst er atletens nyeste ulæste besked i sporet, ikke coachens egen nyere besked.
const newestUnread = (rows, athleteId, track) => (Array.isArray(rows) ? rows : [])
  .filter(m => m?.athlete_id === athleteId && m.sender_role === 'athlete' && !m.read_by_coach && ((m.category || 'besked') === 'teknik' ? 'teknik' : 'besked') === track
    && Number.isFinite(Date.parse(m.created_at)))
  .sort((x, y) => Date.parse(y.created_at) - Date.parse(x.created_at))[0]
const count = n => Number.isSafeInteger(n) && n > 0 ? n : 0
const civilDay = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? activityDay(value) : null
const loggedDay = value => typeof value === 'string' ? activityDay(value) : null

export const hasUndatedPlannedWeek = weeks => weeks.some(w =>
  Number(w.exercise_count) > 0 && !civilDay(w.start_date))

// Pure adapter over existing Dashboard state. Context belongs to the completed
// reads, never to the current render. No query, storage or global flag access.
export function adaptCoachState(props = {}, today = new Date()) {
  const day = activityDay(today)
  const { session, readContext, athletes = [], hiddenAthleteIds = new Set(),
    loading, loadError, calendarWeeks = {}, coachActionsStatus = {},
    coachMorningData = {}, latestByTrack = {}, unreadByTrack = {},
    pendingByTrack = {}, noteSignalEnabled = false, inboxRefreshing = false,
    messageInboxError, videoReviewQueueError } = props
  const reads = [coachActionsStatus.activity, coachMorningData.logs,
    coachMorningData.messages, coachMorningData.videos]
  const owner = session?.user?.id
  const validContext = Boolean(day) && typeof owner === 'string' && owner.length > 0 &&
    readContext?.coachId === owner && readContext.day === day &&
    Array.isArray(readContext.athleteIds)
  const visible = new Map()
  if (validContext && !loading && !loadError) for (const a of athletes) {
    if (typeof a?.id !== 'string' || !readContext.athleteIds.includes(a.id) ||
      a.hidden || hiddenAthleteIds.has(a.id)) continue
    visible.set(a.id, { ...a, name: typeof a.name === 'string' && a.name.trim() ? a.name.trim() : 'Atlet uden navn',
      ...kostFelter(props.kostKlienter, a.id) })
  }
  const scoped = [...visible.values()]
  const plans = Object.fromEntries(scoped.map(a => [a.id,
    Array.isArray(calendarWeeks[a.id]) ? calendarWeeks[a.id].filter(w => w &&
      (!w.athlete_id || w.athlete_id === a.id)) : []]))
  const calendarReady = validContext && !loading && !loadError &&
    coachActionsStatus.calendar === 'ready' &&
    Object.values(calendarWeeks).filter(Array.isArray).flat().length < 1000 &&
    scoped.every(a => own(calendarWeeks, a.id) && Array.isArray(calendarWeeks[a.id]) &&
      plans[a.id].every(w => w.readEvidence?.complete !== false))
  const source = (key, error) => {
    const s = key === 'logs' ? coachActionsStatus.activity : coachMorningData[key]
    const usable = validContext && !loading && !loadError && !error &&
      (key === 'logs' || !inboxRefreshing) && s?.day === day &&
      ['ready', 'partial'].includes(s?.state) && Array.isArray(s.rows) &&
      (key === 'videos' && s.ids === null || Array.isArray(s.ids) && scoped.every(a => s.ids.includes(a.id)))
    const cap = key === 'videos' ? 50 : 1000
    const scopedRows = usable ? s.rows.filter(r => visible.has(r?.athlete_id)) : []
    const validRows = key !== 'logs' || scopedRows.every(r => r.skipped === true ||
      loggedDay(r.logged_at) && loggedDay(r.logged_at) <= day)
    // Ordre 3495: en kilde hentet helt side for side (komplet) er komplet trods 1000 rækker eller flere.
    return { usable: Boolean(usable), complete: Boolean(usable && validRows && s.state === 'ready' && (s.rows.length < cap || s.komplet === true)),
      rows: scopedRows }
  }
  return { day, athletes: scoped, plans, calendarReady,
    rosterReady: Boolean(validContext && !loading && !loadError),
    messages: source('messages', messageInboxError), videos: source('videos', videoReviewQueueError),
    logs: source('logs'), latestByTrack, unreadByTrack, pendingByTrack, noteSignalEnabled,
    isLoading: Boolean(loading || inboxRefreshing || coachActionsStatus.calendar === 'loading' ||
      coachActionsStatus.e2Calendar?.pending > 0 || reads.some(read => read?.state === 'loading')),
    hasError: Boolean(loadError || messageInboxError || videoReviewQueueError ||
      Object.values(coachActionsStatus).includes('error') || reads.some(read => read?.state === 'error')) }
}

export function coachHomeModel(props = {}, today = new Date()) {
  const data = adaptCoachState(props, today)
  const actions = [], inbox = [], waiting = [], signals = [], idag = [], videoKeys = new Set()
  const { day, athletes, plans, messages, videos, logs } = data
  const T = day ? ordinal(day) : null
  // U3 (afsnit 2): nye grunde kun med flaget. L1 skal være komplet for netop
  // denne dag og alle synlige atleter; ellers vises smerte, readiness og check-in ikke.
  const u3 = u3DataEnabled(props.u3Data)
  const source = u3 ? props.u3Attention : null
  const attentionState = !u3 ? null : !source || source.day !== day || !athletes.every(a => source.ids?.includes(a.id)) ? 'loading'
    : source.complete === true ? 'ready' : 'unavailable'
  const u3Nutrition = u3 ? coachNutritionLines(props, day, athletes, data.rosterReady) : null
  const planEntries = u3 ? coachPlanEntries(props, day, data.rosterReady) : null
  // Ordre 2417: ingen log i 3 dage fra den eksisterende aktivitetslæsning (samme regel som Inaktive atleter); ingen ny læsning.
  const noLog = new Map(!day ? [] : inactiveTraining({ enabled: true, athletes, source: props.coachActionsStatus?.activity, today: day,
    loading: data.isLoading, hasError: data.hasError }).rows.map(r => [r.athlete.id, r.days]))
  for (const athlete of athletes) {
    const candidates = []
    let daysLeft = null
    if (messages.usable) for (const track of ['besked', 'teknik']) {
      const pending = data.pendingByTrack[athlete.id]?.[track]
      const n = count(data.noteSignalEnabled === true ? pending?.count : data.unreadByTrack[athlete.id]?.[track])
      const last = data.noteSignalEnabled === true ? pending?.latestNote : data.latestByTrack[athlete.id]?.[track]
      if (!n || !last || last.athlete_id !== athlete.id) continue
      const item = { kind: 'message', key: `message-${athlete.id}-${track}`, athlete, track,
        title: athlete.name, detail: messageText(data.noteSignalEnabled === true ? last : newestUnread(messages.rows, athlete.id, track) || last), count: n,
        createdAt: data.noteSignalEnabled === true ? pending.oldestAt : oldestUnread(messages.rows, athlete.id, track) || last.created_at }
      candidates.push({ key: item.key, athlete, rank: 0, item,
        reason: `${n} ${antalOrd(n, 'ulæst', 'ulæste')} ${track === 'teknik' ? antalOrd(n, 'teknikbesked', 'teknikbeskeder') : antalOrd(n, 'besked', 'beskeder')}` })
    }
    if (videos.usable) for (const video of videos.rows) {
      if (video.athlete_id !== athlete.id || !video.id || video.status !== 'draft' || video.source_mode !== 'athlete_submission') continue
      const videoKey = `${athlete.id}:${video.id}`
      if (videoKeys.has(videoKey)) continue
      videoKeys.add(videoKey)
      const item = { kind: 'video', key: `video-${video.id}`, athlete, video,
        title: athlete.name, detail: VIDEO_VENTER, createdAt: video.created_at || video.analyzed_at }
      candidates.push({ key: item.key, athlete, rank: 0, item, reason: item.detail })
    }
    inbox.push(...candidates)
    if (data.calendarReady) {
      const entry = buildProgramOverblik({ athletes: [athlete], calendarWeeks: plans, today: day })[0]
      // An undated planned week makes the last date uncertain.
      const uncertain = hasUndatedPlannedWeek(plans[athlete.id])
      if (!uncertain) daysLeft = entry?.daysLeft ?? null
      if (!uncertain && entry?.daysLeft !== null && entry?.daysLeft < 7) candidates.push({
        key: `program-${athlete.id}`, athlete, rank: 1, tab: 'program',
        reason: entry.daysLeft < 0 ? 'Programmet er udløbet' : `Programmet slutter om ${entry.daysLeft} ${antalOrd(entry.daysLeft, 'dag', 'dage')}` })
      if (logs.complete && T !== null) {
        const rows = logs.rows.filter(r => r.athlete_id === athlete.id && r.skipped !== true)
        const valid = rows.every(r => loggedDay(r.logged_at) && loggedDay(r.logged_at) <= day)
        const finished = plans[athlete.id].filter(w => Number(w.exercise_count) > 0 &&
          civilDay(w.start_date) &&
          ordinal(w.start_date) + 7 <= T && ordinal(w.start_date) >= T - 14)
          .sort((a, b) => b.start_date.localeCompare(a.start_date))[0]
        if (valid && finished && !rows.some(r => {
          const logged = ordinal(loggedDay(r.logged_at)), start = ordinal(finished.start_date)
          return logged >= start && logged < start + 7
        })) candidates.push({ key: `logs-${athlete.id}`, athlete, rank: 2, tab: 'log',
          reason: `Ingen log i afsluttet programuge ${finished.week_number ?? '?'}; årsagen er ukendt` })
      }
    }
    if (u3) candidates.push(...attentionCandidates({ athlete, day,
      attention: attentionState === 'ready' ? attentionFor(source, athlete.id, day) : null,
      weeks: data.calendarReady ? plans[athlete.id] : null,
      nutritionSource: props.coachNutrition, nutritionReady: u3Nutrition.has(athlete.id), planEntry: planEntries?.get(athlete.id), kvitteringer: props.smerteKvittering }))
    candidates.sort(order)
    const idagEntry = idagRow(idagCandidates({ athlete, candidates, noLogDays: noLog.get(athlete.id), daysLeft }))
    if (idagEntry) idag.push(idagEntry)
    const smerte = candidates.find(c => c.smerte)?.smerte
    const reasons = candidates.map(c => c.reason)
    if (candidates.length) actions.push({ ...candidates[0], reasons, ...(smerte ? { smerte } : {}) })
    // Ordre 2005a (Marc 20. nov.: "husk jeg er pt den eneste træner"): beskeder, videoer og programmets slutning
    // står i forsidens uge. Resten (log, smerte, readiness, check-in, stilstand, protein) tages i check-in i chatten
    // og står som signaler under Mere, én række pr. atlet med de samme grunde.
    const items = candidates.filter(c => c.item)
    if (items.length) waiting.push({ ...items[0], reasons: items.map(c => c.reason) })
    const rest = candidates.filter(c => !c.item && !c.key.startsWith('program-'))
    if (rest.length) signals.push({ ...rest[0], reasons: rest.map(c => c.reason), ...(smerte ? { smerte } : {}) })
  }
  actions.sort(order); inbox.sort(order); waiting.sort(order); signals.sort(order); idag.sort(idagOrder)
  const complete = data.rosterReady && data.calendarReady && messages.complete && videos.complete && logs.complete
  const nutrition = coachNutritionLines(props, day, athletes, data.rosterReady)
  // K-R3-ENTROPI-SAMLET fund 3: en fejlet eller ufuldstaendig kostlaesning maa ikke ligne fravaer.
  const nutritionSource = props.coachNutrition
  const nutritionState = !nutritionSource ? 'loading' : nutritionSource.state === 'ready' ? 'ready'
    : nutritionSource.state === 'partial' ? 'partial' : nutritionSource.state === 'error' ? 'error' : 'loading'
  const summaries = coachAthleteSummaries(data, nutrition, inbox)
  const kostvane = kostvaneTal(props, day, athletes, data.rosterReady)
  const { idag: idagSynlig, uge } = samleForside(idag, coachWeekModel(data))
  // Ordre 2921: hvem trænede i går, fra de samme aktivitetsrækker som Ingen log i 3 dage; ingen ny læsning.
  const traenede = data.rosterReady && logs.usable ? traenedeIGaar({ athletes, rows: logs.rows, day, complete: logs.complete }) : null
  return { ...data, traenede, actions, inbox, waiting, signals, idag: idagSynlig, uge, complete, nutrition, nutritionState, summaries, kostvane, ...(u3 ? { u3: { attentionState } } : {}),
    nutritionReload: typeof nutritionSource?.reload === 'function' ? nutritionSource.reload : null,
    nutritionReloading: nutritionSource?.reloading === true, nutritionTimedOut: nutritionSource?.timedOut === true,
    state: !data.rosterReady ? data.hasError ? 'error' : 'unknown' : athletes.length === 0 ? 'empty' : complete ? 'ready' : 'unknown' }
}

// Ordre 2484 (Marc 28. nov.: "forbedre coach view"): en atlet står kun én gang blandt opgaverne på forsiden. Står atleten
// blandt de synlige i Kræver dig i dag, flyttes grunden fra Mangler ny uge ind i hendes række (ugeGrund, vist i Detaljer),
// så ingen opgave forsvinder. Ordre 2491: også atleter ud over de 5 første (under Vis resten) får grunden i rækken, så ingen står to steder.
function samleForside(idag, uge) {
  const synlige = new Set(idag.map(row => row.athlete.id))
  if (!uge.ready || !synlige.size) return { idag, uge }
  const flyttet = new Map()
  const nyUge = uge.nyUge.filter(row => {
    if (!synlige.has(row.athlete.id)) return true
    // 4357: kost og program kan mangle på samme tid; begge grunde følger med.
    flyttet.set(row.athlete.id, flyttet.has(row.athlete.id) ? `${flyttet.get(row.athlete.id)} · ${row.reason}` : row.reason)
    return false
  })
  if (!flyttet.size) return { idag, uge }
  return { idag: idag.map(row => flyttet.has(row.athlete.id) && synlige.has(row.athlete.id) ? { ...row, ugeGrund: flyttet.get(row.athlete.id) } : row),
    uge: { ...uge, nyUge } }
}

function order(a, b) {
  const stamp = row => { const n = Date.parse(row.item?.createdAt); return Number.isFinite(n) ? n : Infinity }
  return a.rank - b.rank || stamp(a) - stamp(b) ||
    a.athlete.name.localeCompare(b.athlete.name, 'da') || a.key.localeCompare(b.key)
}

// Ordre 3933: en besked- eller videorække åbnes med indbakke-scope, også fra forsiden, så Gem og næste kan nås.
export function openCoachRow(row, callbacks, returnView = 'list') {
  if (row.item) {
    const svar = row.item.kind === 'message' || row.item.kind === 'video'
    if (svar) noterAabnet(row.item)
    // Ordre 4392: husk hvor coachen åbnede videoen fra, så Send fører tilbage dertil.
    noterVideoRetur(row.item, returnView, callbacks)
    return callbacks.openCoachPriorityItem(row.item, svar ? 'inbox' : returnView)
  }
  return callbacks.openProfile(row.athlete, row.tab, returnView)
}

export function selectCoachTab(tab, { setSelectedAthlete, setView }) {
  if (!['home', 'inbox'].includes(tab)) return
  setSelectedAthlete(null)
  setView(tab === 'inbox' ? 'inbox' : 'list')
}

// Only the already scoped, usable reads can contribute to an athlete summary.
// Missing evidence is silent; a partial read can still prove a present activity.
export function coachAthleteSummaries(data, nutrition, inbox) {
  const { day, athletes, logs, messages } = data
  const relative = date => {
    const days = ordinal(day) - ordinal(date)
    return days === 0 ? 'i dag' : days === 1 ? 'i går' : `for ${days} ${antalOrd(days, 'dag', 'dage')} siden`
  }
  const rows = athletes.map(athlete => {
    const activity = []
    const add = (source, field, kind) => {
      const dates = source.map(row => loggedDay(row[field]))
      if (dates.some(date => !date || date > day)) return
      dates.forEach((date, index) => activity.push({ day: date, kind, stamp: Date.parse(source[index][field]) }))
    }
    if (logs.usable) add(logs.rows.filter(r => r.athlete_id === athlete.id && r.skipped !== true), 'logged_at', 'Sidste pas')
    if (messages.usable) {
      const latest = ['besked', 'teknik'].map(track => data.latestByTrack[athlete.id]?.[track])
        .filter(row => row?.athlete_id === athlete.id)
      add([...messages.rows.filter(r => r.athlete_id === athlete.id), ...latest], 'created_at', 'Sidste besked')
    }
    activity.sort((a, b) => b.stamp - a.stamp || a.kind.localeCompare(b.kind, 'da'))
    const last = activity[0]
    const unread = inbox.filter(row => row.athlete.id === athlete.id && row.item.kind === 'message')
      .reduce((sum, row) => sum + row.item.count, 0)
    const parts = [last && `${last.kind} ${relative(last.day)}`, nutrition.get(athlete.id)?.text,
      unread > 0 && `${unread} ${antalOrd(unread, 'ulæst besked', 'ulæste beskeder')}`].filter(Boolean)
    return { athlete, text: parts.join(' · '), lastDay: last?.day, unread,
      hasNews: unread > 0 || last?.day === day }
  })
  rows.sort((a, b) => Number(b.hasNews) - Number(a.hasNews) ||
    (b.lastDay || '').localeCompare(a.lastDay || '') ||
    a.athlete.name.localeCompare(b.athlete.name, 'da') || a.athlete.id.localeCompare(b.athlete.id))
  if (!rows.length) return rows
  const byId = new Map(rows.map(row => [row.athlete.id, row]))
  // Only confirmed unread facts are available to the standalone list model.
  // No pain/deviation flags or inactivity claims are inferred from roster data.
  return coachAthleteList({ today: day, athletes: rows.map(row => ({
    id: row.athlete.id, unreadMessages: row.unread,
  })) }).map(row => byId.get(row.athlete.id))
}

// Ordre 2005a og 2007 (Marc 20. nov.: "optimere mit orkflow"): check-in sker i Claude-chatten, og Marc sender én uge ad
// gangen om søndagen. Forsiden viser derfor, hvem der mangler en ny uge, og hvem der har fået sin uge. Kun kalenderen,
// ingen nye læsninger.
const MONTHS = ['jan.', 'feb.', 'mar.', 'apr.', 'maj', 'jun.', 'jul.', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.']
const shortDay = iso => `${Number(iso.slice(8, 10))}. ${MONTHS[Number(iso.slice(5, 7)) - 1]}`
const isoDay = n => new Date(n * 86400000).toISOString().slice(0, 10)
// En atlet mangler ny uge, når intet program dækker i dag eller senere (udløbet), eller når det er fredag, lørdag eller
// søndag, og ingen sendt uge dækker den kommende mandag. Ellers er ugen sendt. Datoløse uger afgøres af kalderen.
export function ugeStatus(weeks = [], day) {
  const T = ordinal(day)
  if (!Number.isFinite(T)) return { mangler: false, sendt: null }
  const planned = weeks.filter(w => Number(w.exercise_count) > 0 && civilDay(w.start_date))
  const current = planned.filter(w => ordinal(w.start_date) + 7 > T).sort((a, b) => b.start_date.localeCompare(a.start_date))
  if (!current.length) return { mangler: true, reason: 'Programmet er udløbet', sendt: null }
  const dow = new Date(T * 86400000).getUTCDay()
  const nextMonday = T + (8 - dow) % 7
  if ((dow === 5 || dow === 6 || dow === 0) && !planned.some(w => ordinal(w.start_date) <= nextMonday && nextMonday < ordinal(w.start_date) + 7))
    return { mangler: true, reason: 'Ingen uge sendt til næste mandag', sendt: null }
  return { mangler: false, sendt: current[0] }
}
const NY_ATLET_DAGE = 14
const nyOprettet = (createdAt, day) => {
  const created = typeof createdAt === 'string' ? activityDay(createdAt) : null
  return Boolean(created) && created <= day && ordinal(day) - ordinal(created) < NY_ATLET_DAGE
}
export function coachWeekModel(data = {}) {
  const { day, athletes = [], plans = {}, calendarReady } = data
  if (!calendarReady || !day) return { ready: false, nyUge: [], sendt: [] }
  const entries = new Map(buildProgramOverblik({ athletes, calendarWeeks: plans, today: day }).map(e => [e.athlete.id, e]))
  const nyUge = [], sendt = []
  for (const athlete of athletes) {
    const weeks = plans[athlete.id] || []
    // Ordre 2103: en kostklient (kostpakke, intet program) mangler ikke en første træningsuge.
    // Ordre 2113: men en kostuge mangler, når den første ikke er sendt, eller den sendte er løbet ud.
    const kost = kostMangler(athlete, weeks, day)
    if (kost) {
      const reason = kost === 'ny' ? 'Mangler ny kostuge' : 'Mangler første kostuge'
      nyUge.push({ key: `kost-${athlete.id}`, athlete, rank: 1, tab: 'program', reason, reasons: [reason], daysLeft: kost === 'ny' ? -1 : -2 })
      continue
    }
    if (erKostKlient(athlete, weeks)) continue
    // Ordre 4357: en atlet med program og kostpakke mangler også en kostuge, når atleten ser "Ny kostuge er på vej" (4354, samme regel).
    // 4370: og allerede fra torsdag, når intet er sendt til næste mandag.
    if (kostugeManglerCoach(athlete.kostGodkendte, day))
      nyUge.push({ key: `kostuge-${athlete.id}`, athlete, rank: 1, tab: 'kost', reason: 'Mangler ny kostuge', reasons: ['Mangler ny kostuge'], daysLeft: -1 })
    const entry = entries.get(athlete.id)
    // En ny atlet oprettes med status onboarding (entropi-checkin og entropi); uden program mangler første uge.
    // Ordre 2087: appen opretter med status active, så en atlet uden program, oprettet de seneste 14 dage, er også ny.
    if (entry?.status === 'empty' && (athlete.status === 'onboarding' || nyOprettet(athlete.created_at, day))) {
      nyUge.push({ key: `program-${athlete.id}`, athlete, rank: 1, tab: 'program', reason: 'Intet program i appen', reasons: [], daysLeft: Infinity })
      continue
    }
    if (entry?.status !== 'planned' || hasUndatedPlannedWeek(weeks)) continue
    const status = ugeStatus(weeks, day)
    if (status.mangler) {
      nyUge.push({ key: `program-${athlete.id}`, athlete, rank: 1, tab: 'program', reason: status.reason, reasons: [status.reason], daysLeft: entry.daysLeft })
      continue
    }
    const newest = status.sendt
    const n = Number(newest.week_number)
    const label = Number.isSafeInteger(n) && n > 0 ? `Uge ${n}` : 'Ugen'
    sendt.push({ key: `sendt-${athlete.id}`, athlete, rank: 1, tab: 'program', start: newest.start_date,
      reason: `${label} ${shortDay(newest.start_date)} til ${shortDay(isoDay(ordinal(newest.start_date) + 6))}` })
  }
  nyUge.sort((a, b) => a.daysLeft - b.daysLeft || a.athlete.name.localeCompare(b.athlete.name, 'da'))
  sendt.sort((a, b) => b.start.localeCompare(a.start) || a.athlete.name.localeCompare(b.athlete.name, 'da'))
  return { ready: true, nyUge, sendt }
}
