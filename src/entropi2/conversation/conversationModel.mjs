import { conversationThread, athleteUnread, rensDeltTekst, rensDeltVideo } from '../../indbakke2.mjs'
// Ordre 2970: samme filter til samtalens indlæsning (conversationAdapters importerer kun herfra).
export { rensDeltVideo }

export const DEFAULT_ENTROPI2 = false
export function entropi2Enabled(search = '') {
  const values = new URLSearchParams(search).getAll('entropi2')
  return values.length === 1 && values[0] === '1'
}
export const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,120}$/.test(value)
// Presentation only: keep the stored reference and all ordinary message text intact.
// Use the producer's ID contract; tolerate CRLF and trailing whitespace in old data.
export function messageText(row, { hideStandaloneVideoId = false } = {}) {
  const content = row?.content
  // Ordre 2769: atletens kvittering for et videosvar viser ikke sin Video-id-linje; den gemte tekst er uændret.
  const receipt = row?.sender_role === 'athlete' && typeof content === 'string' && content.startsWith('Forstået, jeg prøver det')
    ? /\r?\nVideo-id: ([A-Za-z0-9_-]{1,120})\s*$/.exec(content) : null
  if (receipt) return content.slice(0, receipt.index)
  if (row?.sender_role !== 'coach' || row.category !== 'teknik' || typeof content !== 'string') return content
  // Home opts in to hiding a standalone reference; other surfaces retain their
  // existing first-line behavior, including the legacy Home when Entropi 2 is OFF.
  const marker = (hideStandaloneVideoId ? /(?:^|\r?\n)Video-id: ([^\r\n]*)\s*$/
    : /\r?\nVideo-id: ([^\r\n]*)\s*$/).exec(content)
  return marker && validId(marker[1].trimEnd()) ? content.slice(0, marker.index) : content
}
const validRole = role => role === 'athlete' || role === 'coach'
export function threadFor(athleteId, messages = [], analyses = []) {
  if (!validId(athleteId)) return []
  const unique = rows => [...new Map(rows.filter(row => row && validId(row.id)
    && row.athlete_id === athleteId).map(row => [row.id, row])).values()]
  const videos = unique(analyses).filter(row => row.status === 'shared'
    || row.source_mode === 'athlete_submission' && row.status === 'draft')
  return conversationThread(unique(messages).filter(row => validRole(row.sender_role)
    && typeof row.content === 'string'), videos).map(item => ({ ...item,
      unreadAthlete: item.kind === 'video' ? item.value.status === 'shared' && athleteUnread(item) : athleteUnread(item),
      unreadCoach: item.kind === 'video' ? item.value.source_mode === 'athlete_submission' && !item.value.conversationCoachSeenAt
        : item.value.sender_role === 'athlete' && !item.value.read_by_coach,
      // Ordre 2538: atletens egne beskeder bærer, om coachen har læst dem.
      readByCoach: item.kind === 'message' && item.value.sender_role === 'athlete' && item.value.read_by_coach === true,
      // Ordre 2554: coachens egne beskeder og delte videosvar bærer, om atleten har set dem.
      readByAthlete: item.kind === 'video' ? item.value.status === 'shared' && Boolean(item.value.athlete_seen_at)
        : item.value.sender_role === 'coach' && Boolean(item.value.read_at),
    }))
}
// U9 (Marc 11. nov.): samme kvittering i tråden som på videosiden, med klokkeslæt; atletens note under.
const receiptClock = new Intl.DateTimeFormat('da-DK', { timeZone: 'Europe/Copenhagen', hour: '2-digit', minute: '2-digit' })
export function feedbackText(row, role) {
  if (row.status !== 'shared') {
    const sent = conversationDate(row.created_at)
    // Ordre 2575: coachen ser ikke atletens egen kvittering, men at klippet venter på svar.
    const receipt = role === 'coach'
      ? `Atletens klip${sent ? ` kl. ${receiptClock.format(sent).replace(':', '.')}` : ''} · venter på dit svar`
      : `Sendt til Marc ✓${sent ? ` kl. ${receiptClock.format(sent).replace(':', '.')}` : ''} · afventer feedback`
    const note = row.session_context?.athlete_note
    return typeof note === 'string' && note.trim() ? `${receipt}
${note}` : receipt
  }
  // Ordre 2970: atleten ser delt tekst gennem det fælles ordfilter; coachen ser sin egen tekst uændret.
  const feedback = (role === 'athlete' ? rensDeltTekst(row.athlete_feedback) : row.athlete_feedback) || {}
  // Ordre 2575: har feedbacken flere afsnit, får hvert en overskrift; ét afsnit alene er uændret.
  const used = [['reply', 'Svar:'], ['works', 'Det virker:'], ['focus', 'Fokus:'], ['next_set', 'Næste gang:']].map(([key, title]) => ({ title,
    lines: (Array.isArray(feedback[key]) ? feedback[key] : []).filter(item => typeof item?.text === 'string').map(item => item.text) }))
    .filter(section => section.lines.length)
  // Ordre 2764: coachens gennemgang med tale og tegning afspilles fra "Åbn videofeedback"; fokus står i teksten.
  const talesvar = feedback.talesvar && typeof feedback.talesvar === 'object' && feedback.talesvar.id ? feedback.talesvar : null
  if (talesvar) used.unshift({ title: 'Gennemgang:', lines: ['Coachen har talt og tegnet over din video.',
    ...(typeof talesvar.focus === 'string' && talesvar.focus.trim() ? [`Fokus: ${talesvar.focus.trim()}`] : [])] })
  // Ordre 2784: kort videosvar fra coachen; afspilles fra samme sted som talesvaret.
  const coachvideo = feedback.coachvideo && typeof feedback.coachvideo === 'object' && feedback.coachvideo.id ? feedback.coachvideo : null
  if (coachvideo) used.unshift({ title: 'Videosvar:', lines: ['Coachen har sendt dig en kort video.',
    ...(typeof coachvideo.focus === 'string' && coachvideo.focus.trim() ? [`Fokus: ${coachvideo.focus.trim()}`] : [])] })
  return used.map(section => (used.length > 1 ? [section.title, ...section.lines] : section.lines).join('\n')).join('\n')
    || 'Videofeedback uden tekst.'
}
const videoDate = new Intl.DateTimeFormat('da-DK', {
  timeZone: 'Europe/Copenhagen', day: 'numeric', month: 'short',
})
// A missing or ambiguous wire timestamp must never acquire the device's timezone.
export function conversationDate(value) {
  const match = typeof value === 'string' && /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})$/.exec(value)
  if (!match) return null
  const [, year, month, day, hour, minute, second = '0', zone] = match
  const days = new Date(Date.UTC(Number(year), Number(month), 0)).getUTCDate()
  if (Number(month) < 1 || Number(month) > 12 || Number(day) < 1 || Number(day) > days
    || Number(hour) > 23 || Number(minute) > 59 || Number(second) > 59
    || zone !== 'Z' && (Number(zone.slice(1, 3)) > 23 || Number(zone.slice(4)) > 59)) return null
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date : null
}
// Ordre 2583: videorækken viser løft, kg, reps og RPE, fx "Squat · 140 kg × 3 · RPE 8". Felter der mangler, udelades.
const SET_LIFT = { squat: 'Squat', bench: 'Bænkpres', deadlift: 'Dødløft' }
const setNumber = value => { const n = value == null || value === '' ? NaN : Number(value); return Number.isFinite(n) ? n : null }
export function videoSetLine(row) {
  const kg = setNumber(row?.load_kg), reps = setNumber(row?.reps_count), rpe = setNumber(row?.rpe)
  const load = [kg > 0 ? `${String(kg).replace('.', ',')} kg` : '', reps > 0 ? `× ${reps}` : ''].filter(Boolean).join(' ')
  return [SET_LIFT[row?.lift] || '', load, rpe !== null && rpe >= 0 && rpe <= 10 ? `RPE ${String(rpe).replace('.', ',')}` : ''].filter(Boolean).join(' · ')
}
// Ordre 4019: valglisten skelner klip med løft, dato, klokkeslæt og kg × reps, fx "Squat · 13. dec. kl. 07.52 · 80 kg × 3".
const videoClock = new Intl.DateTimeFormat('da-DK', {
  timeZone: 'Europe/Copenhagen', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})
export function videoLabel(row) {
  const lift = typeof row?.lift === 'string' && row.lift.trim() ? row.lift.trim() : ''
  const date = conversationDate(row?.created_at)
  const load = videoSetLine({ load_kg: row?.load_kg, reps_count: row?.reps_count })
  if (!date && !load) return lift ? `${lift[0].toLocaleUpperCase('da-DK')}${lift.slice(1)}-video` : 'Video'
  const name = SET_LIFT[lift] || (lift ? `${lift[0].toLocaleUpperCase('da-DK')}${lift.slice(1)}` : 'Video')
  const when = date ? `${videoDate.format(date)} kl. ${videoClock.format(date).replace(':', '.')}` : ''
  return [name, when, load].filter(Boolean).join(' · ')
}
// Samme tekst til flere klip får "(2)", "(3)" osv. i rækkefølge; rækkefølgen af rækker bevares.
export function videoLabels(rows) {
  const seen = new Map()
  return (Array.isArray(rows) ? rows : []).map(row => {
    const label = videoLabel(row), n = (seen.get(label) || 0) + 1
    seen.set(label, n)
    return n > 1 ? `${label} (${n})` : label
  })
}
// Ordre 4195: videorækken viser, hvornår selve klippet er filmet, fx "Filmet 13. dec. kl. 07.52".
export function videoFilmet(row) {
  const date = conversationDate(row?.created_at)
  return date ? `Filmet ${videoDate.format(date)} kl. ${videoClock.format(date).replace(':', '.')}` : ''
}
// Ordre 4195: en besked, hvis sidste linje er "Video-id: <id>" (coachens tidssvar, atletens kvittering), hører til det klip.
export function videoSvarId(row) {
  const content = row?.content
  if (typeof content !== 'string' || !validRole(row.sender_role)) return null
  const marker = /\r?\nVideo-id: ([A-Za-z0-9_-]{1,120})\s*$/.exec(content)
  return marker ? marker[1] : null
}
// Svar på et klip i tråden står lige under klippet i deres egen rækkefølge; alt andet bevarer sin plads.
export function samleVideoSvar(thread) {
  const items = Array.isArray(thread) ? thread : []
  const videoKeys = new Map(items.filter(item => item.kind === 'video').map(item => [item.value?.id, item.key]))
  const parentOf = item => item.kind === 'message' ? videoKeys.get(videoSvarId(item.value)) || null : null
  const under = new Map()
  for (const item of items) {
    const parent = parentOf(item)
    if (parent) under.set(parent, [...(under.get(parent) || []), item])
  }
  return items.flatMap(item => parentOf(item) ? [] : item.kind === 'video' ? [item, ...(under.get(item.key) || [])] : [item])
}
const videoSeconds = new Intl.NumberFormat('da-DK', { maximumFractionDigits: 2 })

// A technique message with a human-readable reference, using only messages.content.
// No new wire protocol or claim that a local playback document was shared.
// The last line keeps the selected analysis.id, so two videos of the same lift on the same
// day never produce the same stored reference (INTEGRATION contract: analysis.id, lift, time).
export function timestampContent(row, seconds, text) {
  if (!row || !validId(row.id) || typeof seconds !== 'number' || !Number.isFinite(seconds)
    || seconds < 0 || seconds >= 7200 || typeof text !== 'string' || !text.trim() || text.trim().length > 600)
    throw Error('Vælg video, tidspunkt og en tekst på højst 600 tegn.')
  return `${videoLabel(row)} ved ${videoSeconds.format(seconds)} s\n${text.trim()}\nVideo-id: ${row.id}`
}
