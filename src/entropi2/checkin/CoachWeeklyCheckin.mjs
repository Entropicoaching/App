import * as React from 'react'
import { isoWeek, readLatestWeekly, sentDate, weeklyLine } from './weeklySend.mjs'
import { REPLY_PREFIX, sendCheckinReply } from './checkinSvar.mjs'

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
export function CheckinReply({ athleteId, row, client, send }) {
  const [text, setText] = React.useState('')
  const [status, setStatus] = React.useState({ kind: 'idle' })
  const sending = status.kind === 'sending'
  const submit = async event => {
    event?.preventDefault?.()
    if (sending || !text.trim()) return
    setStatus({ kind: 'sending' })
    try {
      await send({ client: await Promise.resolve(client ?? appClient()), athleteId, row, text })
      setText('')
      setStatus({ kind: 'sent' })
    } catch { setStatus({ kind: 'error' }) }
  }
  return h('form', { onSubmit: submit, 'data-checkin-svar': '' },
    h('textarea', { value: text, onChange: e => { setText(e.target.value); if (status.kind !== 'sending') setStatus({ kind: 'idle' }) },
      placeholder: 'Skriv feedback på check-in', 'aria-label': 'Feedback på check-in', maxLength: 2000, style: field }),
    h('button', { type: 'submit', disabled: sending || !text.trim(), style: button }, sending ? 'Sender …' : 'Send svar'),
    status.kind === 'sent' ? h('div', { style: note, role: 'status', 'data-checkin-svar-sendt': '' }, 'Sendt. Svaret står i Beskeder.') : null,
    status.kind === 'error' ? h('div', { style: { ...note, color: '#c8923a' }, role: 'alert' }, 'Svaret blev ikke sendt. Prøv igen.') : null)
}

// Ordre 3013: har coachen allerede svaret på ugens check-in? Fejl eller manglende opslag tæller som usvaret, så svarfeltet aldrig skjules.
export async function readReplied({ client, athleteId, row }) {
  const week = typeof row?.week_start === 'string' ? isoWeek(row.week_start) : null
  if (!client || typeof client.from !== 'function' || !athleteId || !week) return false
  try {
    const result = await client.from('messages').select('id').eq('athlete_id', athleteId).eq('sender_role', 'coach')
      .like('content', `${REPLY_PREFIX}${week}:%`).limit(1)
    return !result?.error && Array.isArray(result?.data) && result.data.length > 0
  } catch { return false }
}

export default function CoachWeeklyCheckin({ athleteId, client, read = readLatestWeekly, send = sendCheckinReply, readReply = readReplied }) {
  const [state, setState] = React.useState({ athleteId: null, row: null, replied: false })
  useEffect(() => {
    let active = true
    setState({ athleteId: null, row: null, replied: false })
    Promise.resolve(client ?? appClient())
      .then(async resolved => {
        const result = await read({ client: resolved, athleteId })
        const row = result?.state === 'ready' ? result.row : null
        return { row, replied: row ? await readReply({ client: resolved, athleteId, row }) : false }
      })
      .then(({ row, replied }) => { if (active) setState({ athleteId, row, replied }) }, () => {})
    return () => { active = false }
  }, [athleteId, client, read, readReply])
  const row = state.athleteId === athleteId ? state.row : null
  const line = weeklyLine(row)
  if (!line) return null
  const sent = sentDate(row.sent_at)
  // Ordre 3013: usvaret check-in står først (order -1 i Oversigtens kolonne) og har luft under sig over bundmenuen ved 390 px.
  const open = !state.replied
  return h('div', { style: open ? { ...card, order: -1, marginBottom: '4.5rem' } : card, 'data-coach-weekly-checkin': open ? 'usvaret' : '' },
    h('div', { style: label }, sent ? `Ugentligt check-in · sendt ${sent}` : 'Ugentligt check-in'),
    h('div', { style: { fontFamily: mono, fontSize: '0.8rem', color: '#edeae2' } }, line),
    row.comment ? h('details', { open: true, style: { marginTop: '0.5rem' } },
      h('summary', { style: { cursor: 'pointer', minHeight: 44, color: '#b8b4a8', fontSize: '0.8rem' } }, 'Læs kommentar'),
      h('p', { style: { color: '#b8b4a8', fontSize: '0.8rem', lineHeight: 1.5, whiteSpace: 'pre-wrap', margin: '0.25rem 0 0' } }, row.comment)) : null,
    h(CheckinReply, { key: `${athleteId}:${row.week_start}`, athleteId, row, client, send }))
}
