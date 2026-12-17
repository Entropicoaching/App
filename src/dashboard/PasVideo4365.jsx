// Ordre 4365: atletens video fra samme dag står ved passet i Log, så coachen ser video og svar ét sted efter "Se ved passet".
// Kun visning: videoen hentes som i Analyse-fanen (videolageret først, ellers kortlivet signeret URL); svar og × bliver i Indbakken.
import { useEffect, useState } from 'react'
import { supabase } from '../supabase.js'
import { VIDEOCOACH_UPLOAD_BUCKET } from '../videoCoachUpload.js'

import { videoerTilPas } from './pasVideo4365.mjs'

const tidFmt = new Intl.DateTimeFormat('da-DK', { timeZone: 'Europe/Copenhagen', hour: '2-digit', minute: '2-digit' })

// Alle pas i Log henter samtidig; én hentning pr. atlet deles i 2 s (som PasFeedback4328).
const hentninger = new Map()
function hentVideoer(athleteId) {
  const gammel = hentninger.get(athleteId)
  if (!gammel || Date.now() - gammel.at > 2000) {
    hentninger.set(athleteId, { at: Date.now(), promise: Promise.resolve(supabase.from('video_analyses').select('id,athlete_id,video_path,lift,created_at')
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
  return videoer.map(v => {
    const url = urls[v.id]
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
      </div>
    )
  })
}
