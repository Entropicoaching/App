import { isoWeek } from './weeklySend.mjs'

// Ordre 2985 (Marc 6. dec.: check-in "så det kan give feedback"): coachens svar på et check-in er en almindelig
// coachbesked i messages, samme samtale som Beskeder. Kun teksten foran siger, hvilket check-in svaret hører til;
// ingen ny tabel eller kolonne.
export const REPLY_PREFIX = 'Svar på dit check-in uge '
const MAX = 2000

export function checkinReplyContent(row, text) {
  const week = typeof row?.week_start === 'string' ? isoWeek(row.week_start) : null
  const body = typeof text === 'string' ? text.trim() : ''
  if (!week || !body || body.length > MAX) return null
  return `${REPLY_PREFIX}${week}: ${body}`
}

export function isCheckinReply(message) {
  return message?.sender_role === 'coach' && typeof message.content === 'string' && message.content.startsWith(REPLY_PREFIX)
}

// Ordre 3593 (samme mønster som 3560): svaret får sit id i klienten før første forsøg. Samme atlet, uge og tekst
// bruger samme id ved genforsøg, og 23505 på id'et betyder, at første forsøg landede, så det tæller som sendt.
const ventendeSvar = new Map()
const svarIdLandet = error => error?.code === '23505'
  && /messages_pkey|\(id\)/.test(`${error?.message ?? ''} ${error?.details ?? ''}`)

// Én række i messages som coachens øvrige beskeder (indbakkeHandlinger.js). Fejl kastes, så kortet kan sige det.
export async function sendCheckinReply({ client, athleteId, row, text }) {
  const content = checkinReplyContent(row, text)
  if (!client || !athleteId || !content) throw Error('Svaret kan ikke sendes.')
  const noegle = `${athleteId}:${row.week_start}`
  let v = ventendeSvar.get(noegle)
  if (!v || v.content !== content) {
    v = { content, id: globalThis.crypto?.randomUUID?.() }
    ventendeSvar.set(noegle, v)
  }
  const values = { athlete_id: athleteId, sender_role: 'coach', content, category: 'besked' }
  const { error } = await client.from('messages').insert(v.id ? { id: v.id, ...values } : values)
  if (error && !(v.id && svarIdLandet(error))) throw error
  ventendeSvar.delete(noegle)
  return content
}
