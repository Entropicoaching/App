// Ordre 4328: coachen skriver feedback på et pas i Log og ser, om atleten har læst den (messages.read_at).
// Kun Entropi 2 (LogTab får athleteId med coachTabCleanup); samme insert som Indbakkens svar (indbakkeSvar4254).
import { useEffect, useState } from 'react'
import { supabase } from '../supabase.js'
import { pasFeedbackIndhold, pasFeedbackListe, PAS_FEEDBACK_KATEGORI } from '../entropi2/home/pasFeedback4328.mjs'
// Ordre 4335: atletens svar på feedbacken står under den ved passet.
import { feedbackSvarForspand, feedbackSvarTilPas } from '../entropi2/home/feedbackSvar4335.mjs'
// Ordre 4342: Indbakkens "Se ved passet" lander her, ved passet med atletens svar.
import { tagPasMaal, pasMaalILog, glemPasMaal } from '../entropi2/coach/svarTilPas4342.mjs'
// Ordre 4365: atletens video fra samme dag står ved passet.
import PasVideo4365 from './PasVideo4365.jsx'

// Kun samtidige hentninger deles (alle pas i Log på én gang); næste visning af Log henter read_at frisk.
const hentninger = new Map()
function hentFeedback(athleteId, frisk = false) {
  const gammel = hentninger.get(athleteId)
  if (frisk || !gammel || Date.now() - gammel.at > 2000) {
    const hent = (rolle, start) => Promise.resolve(supabase.from('messages').select('id,athlete_id,sender_role,content,read_at,created_at')
      .eq('athlete_id', athleteId).eq('sender_role', rolle).like('content', `${start} %`))
      .then(({ data, error }) => { if (error) throw error; return data || [] })
    hentninger.set(athleteId, { at: Date.now(), promise: Promise.all([hent('coach', 'Feedback på passet'), hent('athlete', 'Svar på feedback til passet').catch(() => [])])
      .then(([feedback, svar]) => ({ feedback: pasFeedbackListe(feedback, athleteId), svar }))
      .catch(() => { hentninger.delete(athleteId); return null }) })
  }
  return hentninger.get(athleteId).promise
}

const mono = { fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', letterSpacing: '0.06em' }

export default function PasFeedback4328({ athleteId, dato, titel }) {
  const [liste, setListe] = useState(null)
  const [aaben, setAaben] = useState(false)
  const [tekst, setTekst] = useState('')
  const [status, setStatus] = useState('')
  useEffect(() => {
    let levende = true
    hentFeedback(athleteId).then(rows => { if (levende) setListe(rows || { feedback: [], svar: [] }) })
    return () => { levende = false }
  }, [athleteId])
  const mine = (liste?.feedback || []).filter(f => f.dato === dato && f.titel === String(titel || 'Pas').trim())
  const svar = mine.length ? feedbackSvarTilPas(liste?.svar, athleteId, dato, titel) : []
  // Ordre 4342: målet bruges én gang, når svaret står på skærmen. 4347: når listen er hentet, bruges målet også
  // uden svar (fx slettet), og Log lander ved passet; så står målet aldrig til næste klik.
  const tilPas = el => {
    if (!el || !liste || !tagPasMaal(athleteId, feedbackSvarForspand(dato, titel))) return
    const svarEl = el.querySelectorAll('[data-coach-pas-feedback-svar]')
    ;(svarEl[svarEl.length - 1] || el).scrollIntoView({ block: 'center' })
  }
  async function send() {
    const content = pasFeedbackIndhold({ dato, titel, tekst })
    if (!content) return
    setStatus('sender')
    const { data, error } = await supabase.from('messages').insert({ athlete_id: athleteId, sender_role: 'coach', content, category: PAS_FEEDBACK_KATEGORI })
      .select('id,athlete_id,sender_role,content').single()
    if (error || !data?.id) { setStatus('fejl'); return }
    setTekst(''); setAaben(false); setStatus('')
    setListe(await hentFeedback(athleteId, true))
  }
  return (
    <div ref={tilPas} data-coach-pas-feedback={dato} style={{ margin: '0 0 1rem' }}>
      {mine.map(f => (
        <div key={f.id} data-coach-pas-feedback-raekke={f.id} style={{ fontSize: '0.8rem', color: '#edeae2', marginBottom: '0.4rem' }}>
          <span style={{ ...mono, color: '#c8923a' }}>Din feedback · </span>{f.tekst}
          <span data-coach-pas-feedback-laest={f.read_at ? 'ja' : 'nej'} style={{ ...mono, marginLeft: '0.5rem', color: f.read_at ? '#6cba6c' : '#7a7770' }}>
            {f.read_at ? 'Læst' : 'Ikke læst endnu'}
          </span>
        </div>
      ))}
      {svar.map(r => (
        <div key={r.id} data-coach-pas-feedback-svar={r.id} style={{ fontSize: '0.8rem', color: '#edeae2', margin: '0 0 0.4rem 0.8rem', paddingLeft: '0.5rem', borderLeft: '2px solid #6cba6c' }}>
          <span style={{ ...mono, color: '#6cba6c' }}>Atletens svar · </span>{r.tekst}
        </div>
      ))}
      <PasVideo4365 athleteId={athleteId} dato={dato} />
      {!aaben && (
        <button type="button" data-coach-pas-feedback-aabn="" onClick={() => setAaben(true)}
          style={{ ...mono, minHeight: '44px', background: 'none', border: '1px solid #4a4844', color: '#edeae2', padding: '0 0.9rem', cursor: 'pointer' }}>
          Feedback på passet
        </button>
      )}
      {aaben && (
        <div>
          <textarea aria-label={`Feedback på ${titel || 'passet'}`} placeholder="Skriv en kort feedback til atleten" value={tekst}
            onChange={e => setTekst(e.target.value)} rows={3}
            style={{ width: '100%', boxSizing: 'border-box', fontSize: '16px', background: '#1c1c18', color: '#edeae2', border: '1px solid #4a4844', padding: '0.5rem' }} />
          <button type="button" data-coach-pas-feedback-send="" disabled={!tekst.trim() || status === 'sender'} onClick={send}
            style={{ ...mono, minHeight: '44px', marginTop: '0.4rem', background: '#c8923a', border: 'none', color: '#141410', padding: '0 1rem', cursor: 'pointer' }}>
            Send til atleten
          </button>
          {status === 'fejl' && <div role="alert" style={{ ...mono, color: '#e0a555', marginTop: '0.4rem' }}>Feedbacken blev ikke sendt. Prøv igen.</div>}
        </div>
      )}
    </div>
  )
}

// Ordre 4347: Log afgør "Se ved passet" ud fra de hentede pas. Ligger passet i en lukket uge, åbnes ugen; findes det
// ikke (ældre end de hentede logs), glemmes målet, og en kort tekst siger det. Skjuler øvelsesfiltret passet, glemmes målet.
export function PasMaal4347({ athleteId, sessions, ugeAf, aabne, aabnUge }) {
  const [mangler, setMangler] = useState(false)
  const fund = pasMaalILog(athleteId, sessions)
  const uge = fund?.pas ? ugeAf(fund.pas) : null
  useEffect(() => {
    if (!fund) return
    if (fund.mangler) { glemPasMaal(); setMangler(true) } else if (!aabne || !aabnUge) glemPasMaal(); else if (!aabne.has(uge)) aabnUge(uge)
  })
  if (!mangler && !fund?.mangler) return null
  return (
    <div role="status" data-coach-pas-maal-mangler="" style={{ ...mono, color: '#e0a555', margin: '0 0 1rem' }}>
      Passet findes ikke længere
    </div>
  )
}
