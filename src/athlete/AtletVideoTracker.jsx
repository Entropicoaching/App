// ORDRE 2820: atletens egen delte video med stangbanen ovenpå, reps og målte fund (bag afbryderen vc-atlet-tracker).
// Data kommer fra get_my_video_playback_v1 (kun atletens egne delte rækker); klippet fra videolageret med en kort adresse.
import { createElement as h, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { supabase } from '../supabase'
import { hentFraVideolager, videolagerUrl } from '../videolager/klient.js'
import { activeRep, barPathTrack, measuredFindings, pointsReached, polyline, repSummary, resolvePlaybackUrl, speedText } from './atletVideoTracker.mjs'

const BUCKET = 'videocoach-uploads'
const mono = "'IBM Plex Mono', monospace"

async function hentAfspilning(analysisId) {
  const { data, error } = await supabase.rpc('get_my_video_playback_v1', { p_analysis_id: analysisId })
  if (error) return { error: 'Videoen kan ikke vises endnu.' }
  const row = Array.isArray(data) ? data[0] : data
  if (!row) return { error: 'Videoen kan ikke vises endnu.' }
  const base = videolagerUrl()
  const url = await resolvePlaybackUrl({
    videoPath: row.video_path,
    lager: base ? async videoPath => {
      const token = (await supabase.auth.getSession())?.data?.session?.access_token
      return hentFraVideolager({ base, token, videoPath })
    } : null,
    storage: async videoPath => (await supabase.storage.from(BUCKET).createSignedUrl(videoPath, 600))?.data?.signedUrl || null,
  })
  return { row, url }
}

export function AtletVideoTracker({ analysisId }) {
  const [state, setState] = useState({ loading: true })
  const [time, setTime] = useState(0)
  const video = useRef(null)
  useEffect(() => {
    let alive = true
    setState({ loading: true })
    hentAfspilning(analysisId).then(result => { if (alive) setState(result) }, () => { if (alive) setState({ error: 'Videoen kan ikke vises endnu.' }) })
    return () => { alive = false }
  }, [analysisId])
  useEffect(() => {
    const el = video.current
    if (!el) return undefined
    let frame = 0
    const tick = () => { setTime(el.currentTime); if (!el.paused && !el.ended) frame = requestAnimationFrame(tick) }
    const start = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(tick) }
    const once = () => setTime(el.currentTime)
    el.addEventListener('play', start); el.addEventListener('seeked', once); el.addEventListener('timeupdate', once)
    return () => { cancelAnimationFrame(frame); el.removeEventListener('play', start); el.removeEventListener('seeked', once); el.removeEventListener('timeupdate', once) }
  }, [state.url])

  if (state.loading) return h('div', { 'data-atlet-tracker': 'henter', style: { color: '#7a7770', fontSize: '0.66rem' } }, 'Henter din video …')
  if (state.error) return h('div', { 'data-atlet-tracker': 'fejl', style: { color: '#7a7770', fontSize: '0.66rem' } }, state.error)

  const track = barPathTrack(state.row.bar_path)
  const reps = repSummary(state.row.rep_details)
  const findings = measuredFindings(state.row.findings)
  const reached = state.url ? pointsReached(track, time) : track?.points.length || 0
  const current = activeRep(reps, time)
  const seek = seconds => { const el = video.current; if (el) { el.currentTime = seconds; el.play?.().catch(() => {}) } }

  const overlay = track && h('svg', {
    'data-atlet-bane': reached, viewBox: `0 0 ${track.width} ${track.height}`, preserveAspectRatio: 'xMidYMid meet', 'aria-hidden': true,
    style: { position: state.url ? 'absolute' : 'static', inset: 0, width: '100%', height: state.url ? '100%' : 220, pointerEvents: 'none', display: 'block' },
  },
  h('polyline', { points: polyline(track.points), fill: 'none', stroke: 'rgba(237,234,226,0.28)', strokeWidth: 2, strokeDasharray: '4 4', vectorEffect: 'non-scaling-stroke' }),
  reached > 1 && h('polyline', { points: polyline(track.points.slice(0, reached)), fill: 'none', stroke: '#c8923a', strokeWidth: 3, strokeLinecap: 'round', strokeLinejoin: 'round', vectorEffect: 'non-scaling-stroke' }),
  reached > 0 && h('circle', { cx: track.points[reached - 1].x, cy: track.points[reached - 1].y, r: 6, fill: '#67dff5', vectorEffect: 'non-scaling-stroke' }))

  return h('div', { 'data-atlet-tracker': state.url ? 'video' : 'uden-video', style: { display: 'grid', gap: '0.6rem' } },
    state.url
      ? h('div', { style: { position: 'relative', background: '#000', width: '100%', maxHeight: '62vh', aspectRatio: track ? `${track.width} / ${track.height}` : '9 / 16', margin: '0 auto' } },
        h('video', { ref: video, src: state.url, controls: true, playsInline: true, preload: 'metadata', 'aria-label': 'Din video', style: { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain' } }),
        overlay)
      : h('div', null,
        h('div', { style: { color: '#7a7770', fontSize: '0.62rem', marginBottom: '0.3rem' } }, 'Videoen kan ikke hentes lige nu. Din stangbane ses herunder.'),
        overlay),
    reps.length > 0 && h('div', { 'data-atlet-reps': reps.length, style: { display: 'flex', flexWrap: 'wrap', gap: '0.4rem' } },
      reps.map(rep => h('button', {
        key: rep.index, type: 'button', onClick: () => seek(rep.start), disabled: !state.url, 'aria-pressed': current === rep.index,
        style: { minHeight: 44, padding: '0.35rem 0.6rem', border: `1px solid ${current === rep.index ? '#c8923a' : 'rgba(237,234,226,0.16)'}`,
          background: current === rep.index ? 'rgba(200,146,58,0.16)' : 'transparent', color: '#edeae2', fontFamily: mono, fontSize: '0.56rem', cursor: state.url ? 'pointer' : 'default' },
      }, `Rep ${rep.index} · ${speedText(rep.speed)}${rep.valid ? '' : ' · usikker'}`))),
    findings.length > 0 && h('div', { 'data-atlet-fund': findings.length },
      h('div', { style: { color: '#7a7770', fontFamily: mono, fontSize: '0.5rem', letterSpacing: '0.06em', textTransform: 'uppercase' } }, 'Målt i videoen'),
      findings.map((item, i) => h('div', { key: i, style: { color: item.kind === 'works' ? '#9fbd9a' : '#d79a83', fontSize: '0.66rem', lineHeight: 1.45, marginTop: '0.25rem' } }, item.text))))
}

// Indgangen fra VideoFeedbackPlayback.jsx: egen rod i kortets sektion, fjernes igen når kortet lukkes.
export function mountAtletVideoTracker(element, { analysisId }) {
  const root = createRoot(element)
  root.render(h(AtletVideoTracker, { analysisId }))
  return () => root.unmount()
}
