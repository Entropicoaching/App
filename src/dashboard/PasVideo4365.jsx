// Ordre 4365: atletens video fra samme dag står ved passet i Log, så coachen ser video og svar ét sted efter "Se ved passet".
// Videoen hentes som i Analyse-fanen (videolageret først, ellers kortlivet signeret URL). Ordre 4371: coachen svarer på videoen her; × bliver i Indbakken.
import { useEffect, useState } from 'react'
import { supabase } from '../supabase.js'
import { VIDEOCOACH_UPLOAD_BUCKET } from '../videoCoachUpload.js'

import { videoerTilPas, coachSvarPaaVideo, kanSvarePaaVideo } from './pasVideo4365.mjs'
// Ordre 4371: coachen svarer på videoen ved passet med Indbakkens egen svarfunktion (video_analyses.athlete_feedback, status shared).
import { sendVideoSvar } from '../entropi2/coach/indbakkeSvar4254.mjs'
import { VIDEO_REPLY_MAX } from './videoSaveApproveShare.mjs'

const tidFmt = new Intl.DateTimeFormat('da-DK', { timeZone: 'Europe/Copenhagen', hour: '2-digit', minute: '2-digit' })

// Alle pas i Log henter samtidig; én hentning pr. atlet deles i 2 s (som PasFeedback4328).
const hentninger = new Map()
function hentVideoer(athleteId) {
  const gammel = hentninger.get(athleteId)
  if (!gammel || Date.now() - gammel.at > 2000) {
    hentninger.set(athleteId, { at: Date.now(), promise: Promise.resolve(supabase.from('video_analyses').select('id,athlete_id,video_path,lift,created_at,status,athlete_feedback')
      .eq('athlete_id', athleteId).eq('source_mode', 'athlete_submission'))
      .then(({ data, error }) => { if (error) throw error; return data || [] })
      .catch(() => { hentninger.delete(athleteId); return [] }) })
  }
  return hentninger.get(athleteId).promise
}

async function hentVideoUrl(videoPath) {
  const lagerKlient = import.meta.env?.VITE_VIDEOLAGER_URL ? await import('../videolager/klient.js') : null
  const lager = lagerKlient ? lagerKlient.videolagerUrl() : ''
  const url = lager ? await lagerKlient.hentFraVideolager({ base: lager, videoPath,
    token: (await supabase.auth.getSession()).data?.session?.access_token }).catch(() => null) : null
  if (url) return url
  const { data, error } = await supabase.storage.from(VIDEOCOACH_UPLOAD_BUCKET).createSignedUrl(videoPath, 600)
  if (error || !data?.signedUrl) throw error || new Error('Videoen kunne ikke åbnes')
  return data.signedUrl
}

const mono = { fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', letterSpacing: '0.06em' }
const LOEFT = { squat: 'Squat', bench: 'Bænk', deadlift: 'Dødløft' }

export default function PasVideo4365({ athleteId, dato }) {
  const [videoer, setVideoer] = useState([])
  const [urls, setUrls] = useState({})
  const [svarAaben, setSvarAaben] = useState(null)
  const [tekst, setTekst] = useState('')
  const [status, setStatus] = useState('')
  useEffect(() => {
    let levende = true
    hentVideoer(athleteId).then(rows => { if (levende) setVideoer(videoerTilPas(rows, dato)) })
    return () => { levende = false }
  }, [athleteId, dato])
  if (!videoer.length) return null
  const aabn = async v => {
    setUrls(u => ({ ...u, [v.id]: 'henter' }))
    const url = await hentVideoUrl(v.video_path).catch(() => 'fejl')
    setUrls(u => ({ ...u, [v.id]: url }))
  }
  const sendSvar = async v => {
    if (!tekst.trim() || status === 'sender') return
    setStatus('sender')
    try {
      await sendVideoSvar({ client: supabase, row: { athlete: { id: athleteId }, item: { video: { id: v.id } } }, text: tekst })
    } catch { setStatus('fejl'); return }
    // Svaret står straks ved videoen; næste hentning læser det fra databasen.
    hentninger.delete(athleteId)
    setVideoer(vs => vs.map(x => x.id === v.id ? { ...x, status: 'shared',
      athlete_feedback: { ...(x.athlete_feedback || {}), reply: [{ text: tekst.trim(), evidence_refs: ['coach_review'] }] } } : x))
    setTekst(''); setSvarAaben(null); setStatus('')
  }
  return videoer.map(v => {
    const url = urls[v.id], svar = coachSvarPaaVideo(v)
    return (
      <div key={v.id} data-coach-pas-video={v.id} style={{ margin: '0 0 0.6rem' }}>
        <div style={{ ...mono, color: '#c8923a', marginBottom: '0.3rem' }}>
          Atletens video · {LOEFT[v.lift] || v.lift || 'Sæt'} · kl. {tidFmt.format(new Date(v.created_at))}
        </div>
        {!url && (
          <button type="button" data-coach-pas-video-aabn="" onClick={() => aabn(v)}
            style={{ ...mono, minHeight: '44px', background: 'none', border: '1px solid #4a4844', color: '#edeae2', padding: '0 0.9rem', cursor: 'pointer' }}>
            Se videoen
          </button>
        )}
        {url === 'henter' && <div style={{ ...mono, color: '#7a7770' }}>Henter videoen</div>}
        {url === 'fejl' && <div role="alert" style={{ ...mono, color: '#e0a555' }}>Videoen kunne ikke åbnes. Prøv igen fra Indbakken.</div>}
        {url && url !== 'henter' && url !== 'fejl' && (
          <video src={url} controls playsInline preload="metadata" style={{ width: '100%', maxHeight: '60vh', background: '#000', display: 'block' }} />
        )}
        {svar && (
          <div data-coach-pas-video-svar={v.id} style={{ fontSize: '0.8rem', color: '#edeae2', margin: '0.4rem 0 0', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
            <span style={{ ...mono, color: '#c8923a' }}>Dit svar på videoen · </span>{svar}
          </div>
        )}
        {kanSvarePaaVideo(v) && svarAaben !== v.id && (
          <button type="button" data-coach-pas-video-svar-aabn="" onClick={() => { setSvarAaben(v.id); setTekst(''); setStatus('') }}
            style={{ ...mono, minHeight: '44px', marginLeft: url ? 0 : '0.5rem', marginTop: url ? '0.4rem' : 0, background: 'none', border: '1px solid #4a4844', color: '#edeae2', padding: '0 0.9rem', cursor: 'pointer' }}>
            Svar på video
          </button>
        )}
        {kanSvarePaaVideo(v) && svarAaben === v.id && (
          <div style={{ marginTop: '0.4rem' }}>
            <textarea aria-label="Svar på videoen" placeholder="Skriv dit svar på videoen" value={tekst} maxLength={VIDEO_REPLY_MAX}
              onChange={e => setTekst(e.target.value)} rows={3}
              style={{ width: '100%', boxSizing: 'border-box', fontSize: '16px', background: '#1c1c18', color: '#edeae2', border: '1px solid #4a4844', padding: '0.5rem' }} />
            <button type="button" data-coach-pas-video-send="" disabled={!tekst.trim() || status === 'sender'} onClick={() => sendSvar(v)}
              style={{ ...mono, minHeight: '44px', marginTop: '0.4rem', background: '#c8923a', border: 'none', color: '#141410', padding: '0 1rem', cursor: 'pointer' }}>
              {status === 'sender' ? 'Sender' : 'Send svar'}
            </button>
            {status === 'fejl' && <div role="alert" style={{ ...mono, color: '#e0a555', marginTop: '0.4rem' }}>Svaret blev ikke sendt. Din tekst er bevaret.</div>}
          </div>
        )}
      </div>
    )
  })
}
