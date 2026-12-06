import { rel1030Feature } from './rel1030.mjs'
export const DEFAULT_INDBAKKE2 = false
export function indbakke2Enabled(search = '') {
  const values = new URLSearchParams(search).getAll('indbakke2')
  return (values.length === 1 && values[0] === '1') || rel1030Feature('indbakke2', search)
}
const time = value => Number.isFinite(Date.parse(value)) ? Date.parse(value) : 0
export function conversationThread(messages = [], videos = []) {
  return [
    ...messages.map(value => ({ kind: 'message', value, at: value.created_at, key: `message:${value.id}` })),
    ...videos.map(value => ({ kind: 'video', value, at: value.shared_at || value.analyzed_at || value.created_at, key: `video:${value.id}` })),
  ].sort((a, b) => time(a.at) - time(b.at) || a.key.localeCompare(b.key))
}
export function athleteUnread(item) {
  return item.kind === 'video' ? !item.value.athlete_seen_at
    : item.value.sender_role === 'coach' && !item.value.read_at
}
export function coachConversations(athletes, messages, videos) {
  return athletes.map(athlete => {
    const own = messages.filter(m => m.athlete_id === athlete.id)
    const thread = conversationThread(own, videos.filter(v => v.athlete_id === athlete.id && v.status === 'shared'))
    return { athlete, thread, unread: own.filter(m => m.sender_role === 'athlete' && !m.read_by_coach).length }
  }).sort((a, b) => Number(b.unread > 0) - Number(a.unread > 0)
    || time(b.thread.at(-1)?.at) - time(a.thread.at(-1)?.at) || a.athlete.id.localeCompare(b.athlete.id))
}

// Same athlete-scoped RPC and page size as the legacy read; opt-in reads older pages too.
export async function readSharedInboxVideos(database) {
  const data = [], seen = new Set()
  try {
    for (let offset = 0; ; offset += 6) {
      const result = await database.rpc('get_my_shared_video_analyses_v3', { p_limit: 6, p_offset: offset })
      if (result.error) return result
      const rows = Array.isArray(result.data) ? result.data : []
      for (const row of rows) {
        if (!row?.id || seen.has(row.id)) throw Error('Videofeedback kunne ikke opdateres. Prøv igen.')
        // Ordre 2970: delt tekst renses for udkastord, før atleten ser den.
        seen.add(row.id); data.push(rensDeltVideo(row))
      }
      if (rows.length < 6) return { data }
    }
  } catch (error) { return { error } }
}

// Acknowledge only coach replies actually displayed in this athlete's inbox.
// Existing messages.read_at is sufficient; no schema or storage changes.
export async function acknowledgeInboxReplies({ enabled = false, database, athleteId,
  messages = [], isCurrent = () => true }) {
  if (enabled !== true || typeof athleteId !== 'string' || !athleteId || !isCurrent()) return {}
  const ids = [...new Set(messages.filter(message => message?.athlete_id === athleteId
    && message.sender_role === 'coach' && !message.read_at
    && typeof message.id === 'string' && message.id
    && typeof message.content === 'string' && message.content.trim()).map(message => message.id))]
  if (!ids.length) return {}
  try {
    const readAt = new Date().toISOString()
    const result = await database.from('messages').update({ read_at: readAt })
      .eq('athlete_id', athleteId).eq('sender_role', 'coach').in('id', ids).select('id')
    if (!isCurrent()) return {}
    const returned = new Set(Array.isArray(result?.data) ? result.data.map(row => row?.id) : [])
    if (!result || result.error || returned.size !== ids.length || ids.some(id => !returned.has(id)))
      return { error: true }
    return { messages: messages.map(message => message.athlete_id === athleteId
      && message.sender_role === 'coach' && ids.includes(message.id)
      ? { ...message, read_at: readAt } : message) }
  } catch { return isCurrent() ? { error: true } : {} }
}

// ORDRE 2970 (Marc 4. dec.: "det var som i det skulle atleten ikke se"; 16. nov.: "så skal videocoach dæleme også
// virke"): ét fælles ordfilter for al delt videotekst, før atleten ser den. Skrift, tale, kort video, tracker og
// samtale bruger samme regel. Delt afgøres af status, som kun coachen kan sætte (RLS entropi_vc3_coach_update og
// a_enforce_athlete_seen_only), aldrig af om athlete_feedback findes; atletens egen kladde bærer også athlete_feedback.
// Ligger her uden nye imports, fordi de lukkede prøve-loadere allerede kender indbakke2.mjs.
export const UDKAST_ORD = /\b(claude\w*|ai|udkast\w*|kladde\w*|forslag\w*)\b/i
export const udkastOrd = text => typeof text === 'string' && UDKAST_ORD.test(text)

// Nøgler, der er id'er, stier, tider eller filtyper, er ikke tekst til atleten og røres ikke.
const IKKE_TEKST = /(^id$|_id$|_path$|_mime$|_at$|^at$|^url$)/

function rens(value, key) {
  if (typeof value === 'string') return key && IKKE_TEKST.test(key) ? value : udkastOrd(value) ? undefined : value
  if (Array.isArray(value)) return value.map(item => rens(item)).filter(item => item !== undefined
    && !(item && typeof item === 'object' && !Array.isArray(item) && Object.keys(item).length === 0))
  if (!value || typeof value !== 'object') return value
  const ud = {}
  let fjernetTekst = false
  for (const [k, v] of Object.entries(value)) {
    const r = rens(v, k)
    if (r === undefined) { if (k === 'text' || k === 'summary') fjernetTekst = true; continue }
    ud[k] = r
  }
  // Et punkt, hvis tekst er fjernet, står ikke tilbage uden tekst.
  return fjernetTekst ? {} : ud
}

export function rensDeltTekst(feedback) {
  if (!feedback || typeof feedback !== 'object') return feedback ?? null
  return rens(feedback)
}

// Rækker fra get_my_shared_video_analyses_v3 (WHERE status = 'shared'): status sættes ud fra kilden, teksten renses.
export function rensDeltVideo(row) {
  if (!row || typeof row !== 'object') return row
  return { ...row, status: 'shared', athlete_feedback: rensDeltTekst(row.athlete_feedback) }
}

// Fokuslinjen på coachens tale- eller videosvar vises kun, hvis den er fri for udkastord.
export const deltFokus = focus => (typeof focus === 'string' && focus.trim() && !udkastOrd(focus) ? focus : null)
