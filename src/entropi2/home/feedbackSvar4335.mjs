// Ordre 4335 (Marc 12. dec.: "coach- og feedbacksiden udvikles"): atleten svarer kort på coachens feedback på et pas.
// Ingen migration: svaret er en almindelig atletbesked med samme dato og titel som feedbacken (pasFeedback4328),
// så coachen ser det i Log ved passet og atleten ser det i Beskeder.
import { createElement as h, useState } from 'react'
import { pasFeedbackDatoTekst, PAS_FEEDBACK_KATEGORI } from './pasFeedback4328.mjs'

const forspand = (dato, titel) => {
  const datoTekst = pasFeedbackDatoTekst(dato)
  return datoTekst ? `Svar på feedback til passet ${datoTekst} (${String(titel || 'Pas').trim()}): ` : ''
}
// Ordre 4342: Log bruger forspandet til at finde passet, som Indbakkens "Se ved passet" peger på.
export const feedbackSvarForspand = forspand

export function feedbackSvarIndhold({ dato, titel, tekst }) {
  const start = forspand(dato, titel), ren = String(tekst ?? '').trim()
  return start && ren ? start + ren : null
}

const tid = row => Date.parse(row?.created_at || '') || 0

// Atletens svar på passet, ældste først. Passet kendes i Log, så hele forspandet sammenlignes:
// en titel med ": " eller "): " kan ikke flytte svaret til et andet pas.
export function feedbackSvarTilPas(messages, athleteId, dato, titel) {
  const start = forspand(dato, titel)
  if (!start || !Array.isArray(messages)) return []
  return messages
    .filter(m => m?.sender_role === 'athlete' && (athleteId == null || m.athlete_id === athleteId)
      && typeof m.content === 'string' && m.content.startsWith(start) && m.content.length > start.length)
    .map(m => ({ id: m.id, tekst: m.content.slice(start.length), created_at: m.created_at }))
    .sort((a, b) => tid(a) - tid(b))
}

// Hjem: "Svar" under kortet med coachens feedback. Svaret markerer også feedbacken læst.
export default function FeedbackSvar4335({ feedback, athleteId, client, styles }) {
  const [aaben, setAaben] = useState(false)
  const [tekst, setTekst] = useState('')
  const [status, setStatus] = useState('')
  if (!feedback || !athleteId) return null
  if (status === 'sendt') {
    return h('p', { 'data-pas-feedback-svar-sendt': '', role: 'status', style: { ...styles.muted, marginTop: -12 } }, 'Dit svar er sendt til coachen.')
  }
  async function send() {
    const content = feedbackSvarIndhold({ dato: feedback.dato, titel: feedback.titel, tekst })
    if (!content || status === 'sender') return
    setStatus('sender')
    try {
      const db = await Promise.resolve(client ?? import('../../supabase.js').then(m => m.supabase))
      const { error } = await db.from('messages').insert({ athlete_id: athleteId, sender_role: 'athlete', content, category: PAS_FEEDBACK_KATEGORI })
      if (error) throw error
      await Promise.resolve(db.from('messages').update({ read_at: new Date().toISOString() }).eq('id', feedback.id).is('read_at', null)).catch(() => {})
      setTekst(''); setStatus('sendt')
    } catch { setStatus('fejl') }
  }
  if (!aaben) {
    return h('button', { type: 'button', 'data-pas-feedback-svar': '', onClick: () => setAaben(true),
      style: { ...styles.secondary, marginTop: -12, marginBottom: 20 } }, 'Svar')
  }
  return h('div', { 'data-pas-feedback-svar-felt': '', style: { marginTop: -12, marginBottom: 20 } },
    h('textarea', { 'aria-label': 'Dit svar til coachen', placeholder: 'Skriv et kort svar til coachen', rows: 3, value: tekst,
      onChange: e => setTekst(e.target.value),
      style: { width: '100%', boxSizing: 'border-box', fontSize: 16, background: '#1c1c18', color: '#edeae2', border: '1px solid #414139', borderRadius: 8, padding: 10, fontFamily: 'inherit' } }),
    h('button', { type: 'button', 'data-pas-feedback-svar-send': '', disabled: !tekst.trim() || status === 'sender', onClick: send,
      style: { ...styles.primary, marginTop: 8 } }, 'Send svar'),
    status === 'fejl' && h('p', { role: 'alert', style: { ...styles.muted, color: '#e0a555', marginTop: 8 } }, 'Svaret blev ikke sendt. Prøv igen.'))
}
