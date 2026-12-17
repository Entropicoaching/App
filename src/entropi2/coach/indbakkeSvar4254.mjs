// Ordre 4254 (Marc 12. dec.: "vi skal udvikle på coach og feedback siden af det"; video: "baseline er jeg bare kan skrive"):
// coachen svarer direkte i Indbakkens række. Ét tryk folder et svarfelt ud; Send gemmer svaret samme sted som i dag
// (besked: messages som samtalen; video: Analyse-fanens createSendReplyHandler), markerer rækken læst og åbner næste ulæste.
import { createElement as h, useEffect, useRef, useState } from 'react'
import { createSendReplyHandler, VIDEO_REPLY_MAX } from '../../dashboard/videoSaveApproveShare.mjs'
import { markerBeskederLaest } from './coachFjern.mjs'

export const kanSvares = row => (row?.item?.kind === 'message' || row?.item?.kind === 'video') && typeof row?.athlete?.id === 'string'
// En række er besvaret, til der kommer noget nyere fra atleten (samme nøgle, nyere tid).
export const svarNoegle = row => `${row?.key}|${row?.item?.createdAt ?? ''}`

// Samme insert som samtalens sendCoachMessageOnce (dashboard/indbakkeHandlinger.js), bekræftet af databasen.
export async function sendBeskedSvar({ client, row, text }) {
  const content = String(text ?? '').trim(), athleteId = row?.athlete?.id
  const track = row?.item?.track === 'teknik' ? 'teknik' : 'besked'
  if (!content) throw new Error('Skriv et svar først')
  const { data, error } = await client.from('messages').insert({ athlete_id: athleteId, sender_role: 'coach', content, category: track })
    .select('id,athlete_id,sender_role,content,category').single()
  if (error) throw error
  if (!data?.id || data.athlete_id !== athleteId || data.sender_role !== 'coach' || data.content !== content)
    throw new Error('Databasen bekræftede ikke beskeden')
  await markerBeskederLaest(client, athleteId, track)
  return true
}

const ingen = () => {}
const knap = { minHeight: 44, padding: '8px 16px', font: 'inherit', color: '#edeae2', background: '#1c1c18', borderWidth: 1,
  borderStyle: 'solid', borderColor: '#59564c', borderRadius: 12, cursor: 'pointer' }
const feltStil = { width: '100%', boxSizing: 'border-box', minHeight: 72, resize: 'vertical', font: 'inherit', color: '#edeae2',
  background: '#141410', border: '1px solid #59564c', borderRadius: 12, padding: 12 }
// Analyse-fanens egen svarfunktion. Rækken fra videokøen har ikke athlete_feedback med, så rækken læses først.
export async function sendVideoSvar({ client, row, text }) {
  const athleteId = row?.athlete?.id, id = row?.item?.video?.id
  if (!String(text ?? '').trim()) throw new Error('Skriv et svar først')
  const { data: analysis, error } = await client.from('video_analyses').select('id,athlete_id,client_analysis_id,status,athlete_feedback')
    .eq('id', id).eq('athlete_id', athleteId).single()
  if (error || !analysis) throw error || new Error('Videoen findes ikke')
  let fejl = null
  const send = createSendReplyHandler({ selectedAthlete: { id: athleteId }, videoAnalysisUpdatingId: null, supabase: client,
    setVideoAnalysisUpdatingId: ingen, setVideoAnalysisReviewError: v => { if (v) fejl = v }, setVideoAnalysisReview: ingen,
    setVideoAnalyses: ingen, setVideoAnalysisFeedbackDraft: ingen, setVideoAnalysisFeedbackDirty: ingen, setVideoAnalysisCloseWarning: ingen,
    fetchVideoCoachHistory: async () => {}, fetchVideoReviewQueue: async () => {}, showFlash: ingen, videoCoachFeedbackDraft: x => x })
  if (!(await send(analysis, text))) throw new Error(fejl || 'Svaret kunne ikke sendes')
  return true
}

export function sendIndbakkeSvar(input) {
  return input?.row?.item?.kind === 'video' ? sendVideoSvar(input) : sendBeskedSvar(input)
}

// Svarfeltet under rækken. Åbn atlet fører stadig til samtalen eller Analyse-fanen som før.
export function IndbakkeSvar({ row, client, onSendt, onAabn, onTilPas, send = sendIndbakkeSvar }) {
  const [tekst, setTekst] = useState('')
  const [sender, setSender] = useState(false)
  const [fejl, setFejl] = useState(null)
  const felt = useRef(null)
  useEffect(() => { felt.current?.focus?.() }, [row.key])
  const video = row.item?.kind === 'video', navn = row.athlete.name
  const klar = Boolean(client) && tekst.trim() && !sender
  const sendNu = async () => {
    if (!klar) return
    setSender(true); setFejl(null)
    try { await send({ client, row, text: tekst }); setTekst(''); onSendt?.(row) }
    catch (error) { setFejl(`Svaret blev ikke sendt. Din tekst er bevaret. ${error?.message ?? ''}`.trim()) }
    finally { setSender(false) }
  }
  return h('div', { 'data-coach-indbakke-svar': row.key, style: { margin: '0 4px 10px', display: 'grid', gap: 8 } },
    // Ordre 4258: rækkens uddrag er afkortet; her står hele noten, så den kan læses helt før svaret.
    // Ordre 4260: noten står venstrestillet i et kort med samme kant som rækken, ikke centreret uden for den.
    !video && typeof row.item?.detail === 'string' && row.item.detail.trim() && h('p', { 'data-coach-indbakke-note': row.key,
      style: { margin: 0, boxSizing: 'border-box', maxWidth: '100%', padding: '12px 16px', textAlign: 'left', color: '#d9d4c8', background: '#1c1c18',
        border: '1px solid #59564c', borderRadius: 12, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' } }, row.item.detail.trim()),
    h('textarea', { ref: felt, value: tekst, rows: 3, maxLength: video ? VIDEO_REPLY_MAX : undefined,
      'aria-label': video ? `Svar på video til ${navn}` : `Svar til ${navn}`, placeholder: video ? 'Skriv dit svar på videoen' : 'Skriv dit svar',
      onChange: e => setTekst(e.target.value), style: feltStil }),
    fejl && h('p', { role: 'alert', style: { margin: 0, color: '#e8a0a0' } }, fejl),
    h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
      h('button', { type: 'button', 'data-coach-indbakke-send': row.key, disabled: !klar, onClick: sendNu,
        style: { ...knap, borderColor: '#c8923a' } }, sender ? 'Sender' : 'Send'),
      // Ordre 4342: et svar på feedback åbner atletens Log ved passet med "Atletens svar".
      typeof onTilPas === 'function' && h('button', { type: 'button', 'data-coach-svar-til-pas': row.key, onClick: onTilPas,
        'aria-label': `Se svaret fra ${navn} ved passet`, style: knap }, 'Se ved passet'),
      typeof onAabn === 'function' && h('button', { type: 'button', 'data-coach-indbakke-aabn': row.key, onClick: onAabn,
        'aria-label': `Åbn atlet ${navn}`, style: knap }, 'Åbn atlet')))
}
