import * as React from 'react'
import { isoWeek, readLatestWeekly, sentDate, weeklyLine } from './weeklySend.mjs'
import { REPLY_PREFIX, sendCheckinReply } from './checkinSvar.mjs'
import { gemCheckinSet, hentCheckinSignaler } from '../coach/checkinSignal.mjs'
import { checkinSetTekst } from '../coach/laestStatus.mjs'

// Ordre 2949: coachen ser atletens seneste ugentlige check-in som tal under Parathed i dag.
// Én linje, kommentaren foldet ind. Ingen række, manglende tabel eller fejl: intet (ingen ny strøm, intet rødt).
const h = React.createElement
// Prøvernes syntetiske React har ingen effekt; så læses intet, og linjen vises ikke.
const useEffect = React.useEffect ?? (() => {})
const appClient = async () => (await import('../../supabase.js')).supabase
const mono = "'IBM Plex Mono', monospace"
const card = { padding: '0.9rem 1.1rem', marginBottom: '1.5rem', border: '1px solid #2a2a25', borderRadius: 4 }
const label = { fontFamily: mono, fontSize: '0.52rem', fontWeight: 500, letterSpacing: '0.14em', textTransform: 'uppercase', color: '#4a4844', marginBottom: '0.3rem' }

const field = { width: '100%', boxSizing: 'border-box', minHeight: 64, marginTop: '0.6rem', padding: '0.6rem', background: '#141412',
  color: '#edeae2', border: '1px solid #2a2a25', borderRadius: 4, fontSize: '0.85rem', fontFamily: 'inherit', resize: 'vertical' }
const button = { minHeight: 44, marginTop: '0.4rem', padding: '0 1rem', background: 'transparent', color: '#edeae2',
  border: '1px solid #c8923a', borderRadius: 4, fontSize: '0.8rem', cursor: 'pointer' }
const note = { color: '#b8b4a8', fontSize: '0.75rem', marginTop: '0.4rem' }

// Ordre 2985: svarfeltet står åbent under check-in'et, så coachen fra Indbakken svarer med to tryk
// (Check-in uge NN, Send svar). Svaret lander i Beskeder; atletens Hjem siger, at coachen har svaret på check-in'et.
// Ordre 3429: kun et lykkedes svar melder videre til kortet (besvaret); fejl giver 'error' og intet kald til onSent.
export async function sendSvar({ send, onSent }) {
  try { await send() } catch { return 'error' }
  onSent?.()
  return 'sent'
}

// Ordre 3429: kortet er usvaret, til opslaget eller et lykkedes Send svar i denne visning siger andet.
export const erUsvaret = ({ replied, answered, athleteId }) => !replied && answered !== athleteId

export function CheckinReply({ athleteId, row, client, send, onSent, coachId, athleteName }) {
  const [text, setText] = React.useState('')
  const [status, setStatus] = React.useState({ kind: 'idle' })
  const sending = status.kind === 'sending'
  // Ordre 3920: favoritsvar hentes først, når svarfeltet vises (egen bid i bundlen).
  const [QuickReplies, setQuickReplies] = React.useState(null)
  useEffect(() => { import('../../dashboard/CoachQuickReplies.mjs').then(m => setQuickReplies(() => m.default), () => {}) }, [])
  const submit = async event => {
    event?.preventDefault?.()
    if (sending || !text.trim()) return
    setStatus({ kind: 'sending' })
    const kind = await sendSvar({ send: async () => send({ client: await Promise.resolve(client ?? appClient()), athleteId, row, text }), onSent })
    // Ordre 3644: feltet er åbent under sendingen; kun den sendte tekst ryddes, ny tekst står tilbage.
    if (kind === 'sent') setText(current => current === text ? '' : current)
    setStatus({ kind })
  }
  return h('form', { onSubmit: submit, 'data-checkin-svar': '' },
    // Ordre 3920: favoritsvar med ét tryk; teksten lægges i feltet, coachen trykker selv Send svar.
    QuickReplies ? h(QuickReplies, { coachId, athleteName, current: text, maxLength: 2000, disabled: sending, onPick: setText }) : null,
    h('textarea', { value: text, onChange: e => { setText(e.target.value); if (status.kind !== 'sending') setStatus({ kind: 'idle' }) },
      placeholder: 'Skriv feedback på check-in', 'aria-label': 'Feedback på check-in', maxLength: 2000, style: field }),
    h('button', { type: 'submit', disabled: sending || !text.trim(), style: button }, sending ? 'Sender …' : 'Send svar'),
    status.kind === 'sent' ? h('div', { style: note, role: 'status', 'data-checkin-svar-sendt': '' }, 'Sendt. Svaret står i Beskeder.') : null,
    status.kind === 'error' ? h('div', { style: { ...note, color: '#c8923a' }, role: 'alert' }, 'Svaret blev ikke sendt. Prøv igen.') : null)
}

// Ordre 4199: smerte over 0 står som eget mærke over tallene, med stedet fra kommentarens første linje
// ("Smerte: venstre knæ", ordre 4156). Fra 7/10 i rødt. Ingen smerte eller intet tal: intet mærke.
export function smerteMaerke(row) {
  const pain = Number(row?.pain)
  if (row?.pain == null || !(pain > 0)) return null
  const sted = typeof row.comment === 'string' ? row.comment.split('\n')[0].match(/^Smerte: (.+)$/)?.[1]?.trim() : ''
  return { tekst: `Smerte ${pain}/10${sted ? ` · ${sted}` : ''}`, hoej: pain >= 7 }
}

// Ordre 3013: har coachen allerede svaret på ugens check-in? Fejl eller manglende opslag tæller som usvaret, så svarfeltet aldrig skjules.
// Ordre 3401: svaret kendes kun på ugenummeret, så kun svar fra ugens start og frem tæller (ikke samme uge sidste år).
export async function readReplied({ client, athleteId, row }) {
  const week = typeof row?.week_start === 'string' ? isoWeek(row.week_start) : null
  if (!client || typeof client.from !== 'function' || !athleteId || !week) return false
  try {
    const result = await client.from('messages').select('id').eq('athlete_id', athleteId).eq('sender_role', 'coach')
      .like('content', `${REPLY_PREFIX}${week}:%`).gte('created_at', row.week_start).limit(1)
    return !result?.error && Array.isArray(result?.data) && result.data.length > 0
  } catch { return false }
}

// Ordre 3919: har atleten set svaret? Samme række som readReplied; read_at sættes, når atleten åbner sporet i Beskeder.
// Returnerer { readAt } (readAt null, når svaret ikke er set), eller null, når svaret ikke findes eller læsningen fejler.
export async function readReplySeen({ client, athleteId, row }) {
  const week = typeof row?.week_start === 'string' ? isoWeek(row.week_start) : null
  if (!client || typeof client.from !== 'function' || !athleteId || !week) return null
  try {
    const result = await client.from('messages').select('id, read_at').eq('athlete_id', athleteId).eq('sender_role', 'coach')
      .like('content', `${REPLY_PREFIX}${week}:%`).gte('created_at', row.week_start).order('created_at', { ascending: false }).limit(1)
    if (result?.error || !Array.isArray(result?.data) || !result.data.length) return null
    return { readAt: typeof result.data[0].read_at === 'string' ? result.data[0].read_at : null }
  } catch { return null }
}

// Ordre 3151: atleterne med ventende check-in ud over den åbne, ældste afsendelse først.
export function naesteCheckin(signaler, athletes, currentId) {
  const sent = athlete => Date.parse(signaler[athlete.id].sent_at)
  const ventende = (Array.isArray(athletes) ? athletes : [])
    .filter(athlete => typeof athlete?.id === 'string' && athlete.id !== currentId && signaler?.[athlete.id])
    .sort((x, y) => sent(x) - sent(y))
  return { next: ventende[0] ?? null, count: ventende.length }
}

// Ordre 3151: efter Send svar går coachen med ét tryk til næste atlet med ventende check-in. Ingen ventende, ingen
// openProfile eller fejl i opslaget: intet vises. Den besvarede og den åbnede atlet markeres som set, som fra Indbakken.
export function NaesteCheckin({ athleteId, athletes, coachId, client, openProfile, readNext = hentCheckinSignaler, markSet = gemCheckinSet }) {
  const [state, setState] = React.useState({ athleteId: null, next: null, count: 0 })
  const ids = (Array.isArray(athletes) ? athletes : []).map(athlete => athlete?.id).filter(id => typeof id === 'string' && id !== athleteId).join(',')
  useEffect(() => {
    let active = true
    if (typeof openProfile !== 'function' || !coachId || !ids) return undefined
    Promise.resolve(client ?? appClient())
      .then(async resolved => {
        await Promise.resolve(markSet(resolved, coachId, athleteId)).catch(() => {})
        return { resolved, signaler: await readNext(resolved, coachId, ids.split(',')) }
      })
      .then(({ resolved, signaler }) => { if (active) setState({ athleteId, client: resolved, ...naesteCheckin(signaler ?? {}, athletes, athleteId) }) }, () => {})
    return () => { active = false }
  }, [athleteId, coachId, client, ids])
  const next = state.athleteId === athleteId ? state.next : null
  if (!next || typeof openProfile !== 'function') return null
  const open = () => {
    Promise.resolve(markSet(state.client, coachId, next.id)).catch(() => {})
    openProfile(next, 'oversigt', 'inbox')
  }
  return h('button', { type: 'button', onClick: open, style: { ...button, marginTop: '0.75rem' }, 'data-naeste-checkin': '' },
    `Næste check-in (${state.count} tilbage) →`)
}

export default function CoachWeeklyCheckin({ athleteId, client, read = readLatestWeekly, send = sendCheckinReply, readReply = readReplied, readSeen = readReplySeen,
  athletes, coachId, openProfile, readNext, markSet }) {
  const [state, setState] = React.useState({ athleteId: null, row: null, replied: false, seen: null })
  const [answered, setAnswered] = React.useState(null)
  useEffect(() => {
    let active = true
    setState({ athleteId: null, row: null, replied: false, seen: null })
    Promise.resolve(client ?? appClient())
      .then(async resolved => {
        const result = await read({ client: resolved, athleteId })
        const row = result?.state === 'ready' ? result.row : null
        const replied = row ? await readReply({ client: resolved, athleteId, row }) : false
        return { row, replied, seen: replied ? await readSeen({ client: resolved, athleteId, row }) : null }
      })
      .then(({ row, replied, seen }) => { if (active) setState({ athleteId, row, replied, seen }) }, () => {})
    return () => { active = false }
  }, [athleteId, client, read, readReply, readSeen])
  const row = state.athleteId === athleteId ? state.row : null
  const line = weeklyLine(row)
  if (!line) return null
  const sent = sentDate(row.sent_at)
  const smerte = smerteMaerke(row)
  // Ordre 3013: usvaret check-in står først (order -1 i Oversigtens kolonne) og har luft under sig over bundmenuen ved 390 px.
  const open = erUsvaret({ replied: state.replied, answered, athleteId })
  return h('div', { style: open ? { ...card, order: -1, marginBottom: '4.5rem' } : card, 'data-coach-weekly-checkin': open ? 'usvaret' : '' },
    h('div', { style: label }, sent ? `Ugentligt check-in · sendt ${sent}` : 'Ugentligt check-in'),
    smerte ? h('div', { role: 'note', 'data-coach-checkin-smerte': smerte.hoej ? 'hoej' : '',
      style: { display: 'inline-block', margin: '0.2rem 0 0.5rem', padding: '0.3rem 0.6rem', borderRadius: 4, fontSize: '0.85rem', fontWeight: 600,
        color: smerte.hoej ? '#f0a08c' : '#e8b25a', border: `1px solid ${smerte.hoej ? '#c45a40' : '#c8923a'}`, background: smerte.hoej ? '#2a1712' : '#2a2114' } },
      smerte.tekst) : null,
    h('div', { style: { fontFamily: mono, fontSize: '0.8rem', color: '#edeae2' } }, line),
    row.comment ? h('details', { open: true, style: { marginTop: '0.5rem' } },
      h('summary', { style: { cursor: 'pointer', minHeight: 44, color: '#b8b4a8', fontSize: '0.8rem' } }, 'Læs kommentar'),
      h('p', { style: { color: '#b8b4a8', fontSize: '0.8rem', lineHeight: 1.5, whiteSpace: 'pre-wrap', margin: '0.25rem 0 0' } }, row.comment)) : null,
    state.replied && state.seen ? h('div', { style: note, 'data-checkin-svar-set': state.seen.readAt ? 'set' : 'ikke' }, checkinSetTekst({ checkin: state.seen })) : null,
    h(CheckinReply, { key: `${athleteId}:${row.week_start}`, athleteId, row, client, send, coachId, athleteName: athletes?.find?.(a => a.id === athleteId)?.name, onSent: () => setAnswered(athleteId) }),
    answered === athleteId ? h(NaesteCheckin, { key: `naeste:${athleteId}`, athleteId, athletes, coachId, client, openProfile,
      ...(readNext ? { readNext } : {}), ...(markSet ? { markSet } : {}) }) : null)
}
