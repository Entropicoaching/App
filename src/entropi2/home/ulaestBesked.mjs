import { hovedloeftFamilie } from '../../exerciseProgress.js'
import { isCheckinReply } from '../checkin/checkinSvar.mjs'
// Ordre 1669: antal ulæste coachbeskeder til linjen på Hjem. Samme regel som fanens prik
// (coach, ingen read_at), minus de beskeder, samtalen har meldt som set via unreadHost.
const seenByConversation = new Map()

// Ordre 1677: et id, der er meldt læst i denne session, forbliver læst; en senere opgørelse fjerner det ikke igen.
export function noteReadMessages(athleteId, ids) {
  if (!athleteId || !Array.isArray(ids)) return
  const seen = seenByConversation.get(athleteId) ?? new Set()
  for (const id of ids) seen.add(id)
  seenByConversation.set(athleteId, seen)
}

// Ordre 3432: samtalens beskedrækker (også dem, den hentede live), så Hjems seneste besked følger med,
// selv om værtens messages ikke opdateres (AthleteView er låst). Kun samme atlet; værten og samtalen flettes efter id.
const conversationMessages = new Map()
export function noteConversationMessages(athleteId, rows) {
  if (!athleteId || !Array.isArray(rows)) return
  const known = conversationMessages.get(athleteId) ?? new Map()
  for (const row of rows) if (row?.id && row.athlete_id === athleteId) known.set(row.id, row)
  conversationMessages.set(athleteId, known)
}

export function withConversationMessages(messages, athleteId) {
  const known = conversationMessages.get(athleteId)
  if (!known?.size) return messages
  const host = Array.isArray(messages) ? messages : []
  const byId = new Map(host.filter(m => m?.id).map(m => [m.id, m]))
  let added = false
  for (const [id, row] of known) {
    const own = byId.get(id)
    if (!own) { byId.set(id, row); added = true }
    else if (!own.read_at && row.read_at) byId.set(id, row)
  }
  if (!added) return host.map(m => byId.get(m?.id) ?? m)
  const time = m => typeof m?.created_at === 'string' ? m.created_at : ''
  return [...host.filter(m => !m?.id), ...byId.values()].sort((a, b) => time(a) < time(b) ? -1 : time(a) > time(b) ? 1 : 0)
}

function unreadCoachMessages(messages, athleteId) {
  if (!Array.isArray(messages)) return []
  const seen = seenByConversation.get(athleteId)
  return messages.filter(m => m?.sender_role === 'coach' && !m.read_at && !seen?.has(m.id))
}

export function unreadCoachCount(messages, athleteId) {
  return unreadCoachMessages(messages, athleteId).length
}

// Ordre 2985: sand, når alle ulæste coachbeskeder er svar på et check-in (teksten foran fra checkinSvar.mjs).
export function unreadAreCheckinReplies(messages, athleteId) {
  const unread = unreadCoachMessages(messages, athleteId)
  return unread.length > 0 && unread.every(isCheckinReply)
}

// Ordre 1671: coachens svar på en video er en delt video_analyses-række uden athlete_seen_at, ikke en besked.
// Hjem får ikke rækkerne som prop (AthleteView er hash-låst), så den eksisterende hentning melder dem hertil.
const sharedVideos = new Map()
// Ordre 1677: en video, samtalen har meldt læst, forbliver læst, selv om en senere hentning endnu mangler athlete_seen_at.
const readVideos = new Map()
// Ordre 2767: rækkerne selv, så Hjem kan vise coachens fokus; hentningen henter dem allerede.
const sharedRows = new Map()

export function noteSharedVideos(athleteId, rows) {
  if (!athleteId || !Array.isArray(rows)) return
  const read = readVideos.get(athleteId)
  sharedRows.set(athleteId, rows.filter(r => r?.id))
  sharedVideos.set(athleteId, new Map(rows.filter(r => r?.id).map(r => [r.id, !!r.athlete_seen_at || !!read?.has(r.id)])))
}

// Ordre 2804: ældre svar ud over de seks viste, kun til coachens fokus ved stangen; ulæst-tælleren rører dem ikke.
const focusRows = new Map()
export function noteFocusVideos(athleteId, rows) {
  if (!athleteId || !Array.isArray(rows)) return
  focusRows.set(athleteId, rows.filter(r => r?.id))
}

export function noteReadVideos(athleteId, ids) {
  if (!athleteId || !Array.isArray(ids)) return
  const read = readVideos.get(athleteId) ?? new Set()
  for (const id of ids) read.add(id)
  readVideos.set(athleteId, read)
  const known = sharedVideos.get(athleteId)
  if (known) for (const id of ids) if (known.has(id)) known.set(id, true)
}

export function unreadVideoCount(athleteId) {
  return [...(sharedVideos.get(athleteId)?.values() ?? [])].filter(seen => !seen).length
}

// Teksten på Hjems ene linje: samme linje som 1669, kun ordene skifter, når coachen har svaret på en video.
// Ordre 2985: er den ene ulæste besked coachens svar på et check-in, siger linjen det.
export function unreadCoachLabel(messages, videos, { checkinSvar = false } = {}) {
  if (messages + videos === 0) return null
  if (videos === 0 && messages === 1 && checkinSvar) return 'Coachen har svaret på dit check-in'
  if (videos === 0) return messages === 1 ? 'Ny besked fra din coach' : `${messages} nye beskeder fra din coach`
  if (messages === 0) return videos === 1 ? 'Coachen har svaret på din video' : `Coachen har svaret på ${videos} af dine videoer`
  return `${messages + videos} nye svar fra din coach`
}

// Ordre 2767: coachens fokus (ellers første næste sæt, ellers det der virker) fra den delte videos athlete_feedback.
export function videoFeedbackText(row) {
  const fb = row?.athlete_feedback
  if (!fb || typeof fb !== 'object') return ''
  // Ordre 3364: en markørs fokus (nyeste vinder) går forud for det skriftlige, samme tekst som pas-kortet.
  const markoerFokus = nyesteMarkoerFokus(fb)
  if (markoerFokus) return markoerFokus
  // Ordre 4344: videocoachens egne tekster (evidence_refs uden coach_review) står i samme felter, når atleten sender.
  // Coachens skrevne ord vinder over dem; analysens tekst er kun udvej, når coachen intet har skrevet.
  const auto = i => Array.isArray(i?.evidence_refs) && i.evidence_refs.length > 0 && !i.evidence_refs.includes('coach_review')
  for (const medAuto of [false, true]) {
    for (const key of ['focus', 'next_set', 'works', 'reply']) {
      const item = Array.isArray(fb[key]) ? fb[key].find(i => typeof i?.text === 'string' && i.text.trim() && (medAuto || !auto(i))) : null
      if (item) return item.text.trim()
    }
  }
  // Ordre 2802: coachens korte video og talesvar skriver kun deres egen markør; så kendes teksten fra coachFokus,
  // og uden fokus siger linjen, hvad coachen har sendt.
  const fokus = coachFokus(fb)
  if (fokus) return fokus
  if (fb.coachvideo && typeof fb.coachvideo === 'object') return 'Coachen har sendt dig en kort video'
  if (fb.talesvar && typeof fb.talesvar === 'object') return 'Coachen har talt over din video'
  return ''
}

// Ordre 2794: ét sted vælger coachens fokus for et videosvar (kvitteringen og dagens pas). Coachens nyeste svar vinder
// (markørens at); ved samme tidspunkt, eller uden tidspunkt, coachvideo, så tale, så skrift. Skrift: fokus, eventuelt første næste sæt, til sidst reply.
function nyesteMarkoerFokus(fb) {
  const markoer = ['coachvideo', 'talesvar'].map((key, rang) => {
    const m = fb[key]
    const text = m && typeof m === 'object' && typeof m.focus === 'string' ? m.focus.trim() : ''
    return text ? { text, at: Date.parse(m.at) || 0, rang } : null
  }).filter(Boolean).sort((a, b) => b.at - a.at || a.rang - b.rang)
  return markoer.length ? markoer[0].text : ''
}

export function coachFokus(feedback, { naesteSaet = false } = {}) {
  const fb = feedback && typeof feedback === 'object' ? feedback : {}
  const markoerFokus = nyesteMarkoerFokus(fb)
  if (markoerFokus) return markoerFokus
  const forste = list => (Array.isArray(list) ? list : []).map(i => typeof i?.text === 'string' ? i.text.trim() : '').find(Boolean) || ''
  // Ordre 2808: coachens rene skriftlige svar (reply) er sidste udvej efter focus og næste sæt.
  return forste(fb.focus) || (naesteSaet ? forste(fb.next_set) : '') || forste(fb.reply)
}

// Ordre 2781: coachens fokus (kun focus) fra det nyeste delte videosvar, højst 21 dage gammelt, for samme løft som øvelsen i dagens pas.
// Uafhængig af ulæst-status, så fokus står ved stangen også efter samtalen er læst.
const LIFT_FAMILIE = { squat: 'squat', bench: 'baenk', deadlift: 'doedloeft', sumo: 'sumo' }
const FOKUS_DAGE = 21
export function videoFocusForExercise(athleteId, exerciseName, now) {
  const family = hovedloeftFamilie(exerciseName)
  if (!family || !Number.isFinite(now)) return null
  const at = r => Date.parse(r.shared_at || r.analyzed_at || r.created_at) || 0
  const fokus = r => coachFokus(r?.athlete_feedback)
  const shown = sharedRows.get(athleteId) ?? [], ids = new Set(shown.map(r => r.id))
  const row = [...shown, ...(focusRows.get(athleteId) ?? []).filter(r => !ids.has(r.id))]
    .filter(r => LIFT_FAMILIE[r.lift] === family && fokus(r) && at(r) > 0 && now - at(r) <= FOKUS_DAGE * 86400000)
    .sort((a, b) => at(b) - at(a))[0]
  return row ? fokus(row) : null
}

// Ordre 3331: nyeste videosvar med tekst, læst eller ej (Enkel visning); samme rækker og samme tekst som homeVideoAnswer.
export function senesteVideoSvar(athleteId) {
  const at = r => Date.parse(r.shared_at || r.analyzed_at || r.created_at) || 0
  const video = (sharedRows.get(athleteId) ?? []).filter(r => videoFeedbackText(r)).sort((a, b) => at(b) - at(a))[0]
  return video ? { id: video.id, text: videoFeedbackText(video) } : null
}

// Nyeste ulæste videosvar med tekst, hvis det er nyere end den nyeste ulæste coachbesked; ellers null.
export function homeVideoAnswer(messages, athleteId) {
  const known = sharedVideos.get(athleteId)
  const at = r => Date.parse(r.shared_at || r.analyzed_at || r.created_at) || 0
  const video = (sharedRows.get(athleteId) ?? []).filter(r => known?.get(r.id) === false && videoFeedbackText(r))
    .sort((a, b) => at(b) - at(a))[0]
  if (!video) return null
  const seen = seenByConversation.get(athleteId)
  const newestMessage = Math.max(0, ...(Array.isArray(messages) ? messages : [])
    .filter(m => m?.sender_role === 'coach' && !m.read_at && !seen?.has(m.id))
    .map(m => Date.parse(m.created_at) || 0))
  if (newestMessage > at(video)) return null
  return { id: video.id, text: videoFeedbackText(video), at: video.shared_at || video.analyzed_at || video.created_at }
}
