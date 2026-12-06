// Ordre 2784: coachens korte videosvar. Ren DOM uden React, indlæses først ved tryk (import() i knappen).
// Coachen optager højst 60 s i 720p eller mindre, eller vælger fra kamerarullen (afvises over grænsen).
import { FARVE, el, knap, mmss } from './videoTalesvarOverlay.mjs'
import { delVideoVedSvar, kanDeleVedSvar } from './videoTalesvar.mjs'
import { deltFokus } from './athlete/atletDeltTekst.mjs'
import {
  COACHVIDEO_BITRATE, COACHVIDEO_AUDIO_BITRATE, COACHVIDEO_BUCKET, COACHVIDEO_FOKUS_MAX, COACHVIDEO_MAX_MS, COACHVIDEO_TABLE,
  coachvideoMarkoer, coachvideoSti, grundVideotype, kameraKrav, tjekOptagelse, tjekValgtFil, vaelgVideotype, varighedMsFraSek,
} from './videoCoachvideo.mjs'
import { COACHVIDEO_LOFT_BESKED, lavByteLoft, vedVideoFejl, videoFejlTekst } from './videoFejl2800.mjs'
import { skalTrykkesNed, tjekRulleFil, trykRulleFilNed } from './videoCoachRulle2799.mjs'

function lavRamme(titel, onLuk) {
  const rod = el('div', { role: 'dialog', 'aria-label': titel, 'data-coachvideo': '2784',
    style: `position:fixed;inset:0;z-index:2147483000;background:${FARVE.bg};color:${FARVE.tekst};display:block;overflow-y:auto;overflow-x:hidden;font-family:'IBM Plex Sans',sans-serif` })
  const top = el('div', { style: 'display:flex;justify-content:space-between;align-items:center;gap:0.5rem;padding:0.6rem 0.75rem' },
    el('div', { style: 'font-weight:600;font-size:0.9rem;min-width:0' }, titel),
    knap('Luk', () => onLuk(), 'min-width:64px'))
  const video = el('video', { playsinline: '', preload: 'auto', style: 'display:block;width:100%;max-height:52vh;object-fit:contain;background:#000' })
  const fejl = el('div', { role: 'alert', hidden: '', style: `padding:0.5rem 0.75rem;color:${FARVE.rod};font-size:0.82rem` })
  vedVideoFejl(video, fejl)
  rod.append(top, video, fejl)
  return { rod, video }
}

// ---------- Coachen ----------
export async function aabnCoachVideoSvar({ analysis, athleteId, supabase, showFlash = () => {}, onSendt = () => {}, mediaDevices, MediaRecorderImpl } = {}) {
  const md = mediaDevices || navigator.mediaDevices
  const MR = MediaRecorderImpl || globalThis.MediaRecorder
  let stream = null, recorder = null, chunks = [], blob = null, varighedMs = 0, lukket = false, stopTimer = 0, tikTimer = 0, startet = 0, url = '', loftNaaet = false

  const ryd = () => { clearTimeout(stopTimer); clearInterval(tikTimer); stream?.getTracks().forEach(t => t.stop()); stream = null }
  const luk = () => {
    lukket = true; tryk?.abort()
    try { recorder?.state === 'recording' && recorder.stop() } catch {}
    ryd()
    if (url) URL.revokeObjectURL(url)
    ramme.rod.remove()
  }
  const ramme = lavRamme('Kort videosvar til atleten', luk)
  const { rod, video } = ramme
  video.muted = true

  const info = el('div', { style: `padding:0.4rem 0.75rem;color:${FARVE.mat};font:0.7rem 'IBM Plex Mono',monospace` },
    [analysis?.lift, analysis?.load_kg != null ? `${analysis.load_kg} kg` : '', analysis?.reps_count ? `${analysis.reps_count} reps` : '']
      .filter(Boolean).join(' · '))
  const status = el('div', { 'aria-live': 'polite', style: `padding:0 0.75rem;color:${FARVE.cyan};font-size:0.78rem;min-height:1.2em` },
    `Optag højst ${COACHVIDEO_MAX_MS / 1000} sekunder, eller vælg en kort video fra kamerarullen.`)
  const fokus = el('input', { type: 'text', maxlength: String(COACHVIDEO_FOKUS_MAX), placeholder: 'Ét fokus til næste sæt, fx Brystet op ud af hullet', 'aria-label': 'Fokus til næste sæt',
    style: `width:100%;box-sizing:border-box;min-height:44px;border:1px solid rgba(237,234,226,0.12);background:${FARVE.panel};color:${FARVE.tekst};padding:0 0.6rem;font-size:0.85rem` })
  const fokusBoks = el('label', { style: 'display:grid;gap:0.3rem;padding:0.4rem 0.75rem 0.6rem' }, el('span', { style: `color:${FARVE.cyan};font-size:0.72rem` }, 'Fokus til næste sæt'), fokus)
  const fil = el('input', { type: 'file', accept: 'video/*', 'aria-label': 'Vælg video fra kamerarullen', style: 'display:none' })
  const knapper = el('div', { style: 'display:flex;gap:0.4rem;flex-wrap:wrap;padding:0.5rem 0.75rem 1rem' })
  const startKnap = knap('Optag', () => start(), `border-color:${FARVE.rod};color:${FARVE.rod}`)
  const stopKnap = knap('Stop', () => stop())
  stopKnap.disabled = true
  const rullen = knap('Vælg fra kamerarullen', () => fil.click())
  const send = knap('Send til atleten', () => sendNu(), `background:${FARVE.cyan};color:#0b0b09;border-color:${FARVE.cyan}`)
  send.disabled = true
  knapper.append(startKnap, stopKnap, rullen, send, fil)
  rod.append(info, status, fokusBoks, knapper)
  document.body.append(rod)

  const klar = (b, ms, kilde) => {
    blob = b; varighedMs = ms
    if (url) URL.revokeObjectURL(url)
    url = URL.createObjectURL(b)
    video.muted = false; video.controls = true; video.srcObject = null; video.src = url
    const tjek = tjekOptagelse({ bytes: b.size, durationMs: ms })
    send.disabled = !tjek.ok
    status.style.color = tjek.ok ? FARVE.cyan : FARVE.rod
    status.textContent = tjek.ok ? `${kilde} ${mmss(ms)}, ${(b.size / 1048576).toFixed(1)} MB. Se den, og send.` : tjek.fejl
  }

  // Ordre 2799: quicktime (iPhone .MOV) og for store klip trykkes ned til 720p, 1,5 Mbps og gemmes som mp4.
  const lavMedia = () => ({
    canvas: () => document.createElement('canvas'),
    recorder: (s, profil) => {
      const mimeType = vaelgVideotype(t => MR?.isTypeSupported?.(t))
      return new MR(s, { ...(mimeType ? { mimeType } : {}), ...profil })
    },
    file: (dele, type) => new Blob(dele, { type: grundVideotype(type) || 'video/webm' }),
  })
  let tryk = null
  fil.addEventListener('change', () => {
    const f = fil.files?.[0]
    if (!f) return
    tryk?.abort(); tryk = null
    const probe = el('video', { preload: 'metadata', playsinline: '' })
    const u = URL.createObjectURL(f)
    const afvis = fejl => { URL.revokeObjectURL(u); tryk = null; blob = null; send.disabled = true; status.style.color = FARVE.rod; status.textContent = fejl; fil.value = '' }
    const straks = tjekRulleFil(f, NaN)
    if (!straks.ok) return afvis(straks.fejl)
    let afgjort = false
    let venter
    const faerdig = async sek => {
      if (afgjort) return
      afgjort = true; clearTimeout(venter)
      const tjek = tjekRulleFil(f, sek)
      if (!tjek.ok) return afvis(tjek.fejl)
      const ms = varighedMsFraSek(sek)
      if (ms === null) return afvis('Videoens længde kunne ikke læses. Vælg en anden eller optag her.')
      if (!skalTrykkesNed(f)) {
        const t = tjekValgtFil(f, sek)
        URL.revokeObjectURL(u)
        if (!t.ok) return afvis(t.fejl)
        return klar(f, ms, 'Valgt')
      }
      if (!MR || !probe.captureStream && !probe.mozCaptureStream) return afvis('Denne browser kan ikke trykke videoen ned. Klip i telefonens editor, og vælg den korte fil.')
      status.style.color = FARVE.cyan; status.textContent = 'Trykker videoen ned, det tager ca. lige så lang tid som klippet. Vent…'
      send.disabled = true; probe.preload = 'auto'
      tryk = new AbortController()
      const mitTryk = tryk
      const ud = await trykRulleFilNed({ file: f, video: probe, durationSec: sek, media: lavMedia(), clock: { timeout: (fn, t) => setTimeout(fn, t), clear: id => clearTimeout(id) }, signal: mitTryk.signal })
      URL.revokeObjectURL(u)
      if (mitTryk !== tryk) return
      tryk = null
      if (!ud.ok) return afvis(ud.fejl)
      klar(ud.file, ms, 'Nedtrykket')
      fil.value = ''
    }
    probe.onloadedmetadata = () => {
      if (Number.isFinite(probe.duration)) return faerdig(probe.duration)
      // Uden varighed (Infinity): et spring til slutningen får afspilleren til at regne den ud.
      probe.ondurationchange = () => { if (Number.isFinite(probe.duration)) { probe.ondurationchange = null; faerdig(probe.duration) } }
      probe.onseeked = () => { probe.onseeked = null; faerdig(probe.duration) }
      status.style.color = FARVE.cyan; status.textContent = 'Læser videoen…'
      venter = setTimeout(() => faerdig(probe.duration), 4000)
      try { probe.currentTime = 1e101 } catch { faerdig(NaN) }
    }
    probe.onerror = () => {
      const c = probe.error ? probe.error.code : 0
      afvis(videoFejlTekst(c))
    }
    probe.src = u
  })

  async function start() {
    if (stream || recorder?.state === 'recording') return
    if (!md?.getUserMedia || !MR) { status.textContent = 'Telefonen kan ikke optage video her. Vælg en video fra kamerarullen.'; return }
    try { stream = await md.getUserMedia(kameraKrav()) }
    catch { status.textContent = 'Kamera eller mikrofon blev ikke tilladt.'; status.style.color = FARVE.rod; return }
    if (lukket) { ryd(); return }
    const mimeType = vaelgVideotype(t => MR.isTypeSupported?.(t))
    chunks = []
    try { recorder = new MR(stream, { ...(mimeType ? { mimeType } : {}), videoBitsPerSecond: COACHVIDEO_BITRATE, audioBitsPerSecond: COACHVIDEO_AUDIO_BITRATE }) }
    catch { ryd(); status.style.color = FARVE.rod; status.textContent = 'Telefonen kan ikke optage video her. Vælg en video fra kamerarullen.'; return }
    loftNaaet = false
    const loft = lavByteLoft({ onLoft: () => { loftNaaet = true; stop() } })
    recorder.ondataavailable = e => { if (e.data?.size) { chunks.push(e.data); loft.laeg(e.data.size) } }
    recorder.onstop = () => {
      if (lukket) return
      const ms = Math.min(COACHVIDEO_MAX_MS, Math.round(performance.now() - startet))
      const type = grundVideotype(recorder.mimeType || mimeType || chunks[0]?.type)
      const b = new Blob(chunks, { type })
      ryd()
      startKnap.disabled = false; stopKnap.disabled = true; rullen.disabled = false
      klar(b, ms, 'Optaget')
      if (loftNaaet) { loftNaaet = false; status.textContent = `${COACHVIDEO_LOFT_BESKED}. ${status.textContent}` }
    }
    video.controls = false; video.muted = true; video.src = ''; video.srcObject = stream; video.play().catch(() => {})
    startet = performance.now()
    recorder.start(1000)
    startKnap.disabled = true; stopKnap.disabled = false; rullen.disabled = true; send.disabled = true
    status.style.color = FARVE.cyan
    const tik = () => { status.textContent = `Optager ${mmss(performance.now() - startet)} af ${mmss(COACHVIDEO_MAX_MS)}. Stop, når du er færdig.` }
    tik(); tikTimer = setInterval(tik, 500)
    stopTimer = setTimeout(() => stop(), COACHVIDEO_MAX_MS)
  }

  function stop() {
    if (recorder?.state !== 'recording') return
    clearTimeout(stopTimer); clearInterval(tikTimer)
    try { recorder.stop() } catch {}
  }

  async function sendNu() {
    if (!blob || !supabase) return
    send.disabled = true; status.style.color = FARVE.cyan; status.textContent = 'Sender…'
    const id = globalThis.crypto?.randomUUID?.()
    const mime = grundVideotype(blob.type)
    const sti = coachvideoSti({ athleteId, analysisId: analysis.id, id, mime })
    const fokusTekst = fokus.value.trim().slice(0, COACHVIDEO_FOKUS_MAX)
    try {
      if (!sti) throw new Error('Videotypen kan ikke gemmes')
      if (!kanDeleVedSvar(analysis)) throw new Error('Godkend målingen først, så kan svaret deles med atleten')
      const up = await supabase.storage.from(COACHVIDEO_BUCKET).upload(sti, blob, { contentType: mime, upsert: false })
      if (up.error) throw up.error
      const markoer = coachvideoMarkoer({ id, durationMs: varighedMs, fokus: fokusTekst })
      const row = { id, analysis_id: analysis.id, athlete_id: athleteId, lift: analysis.lift || null, video_path: sti, video_mime: mime,
        size_bytes: blob.size, duration_ms: markoer.duration_ms, focus: markoer.focus }
      const ins = await supabase.from(COACHVIDEO_TABLE).insert(row).select('id').single()
      if (ins.error) throw ins.error
      const gammel = analysis.athlete_feedback && typeof analysis.athlete_feedback === 'object' ? analysis.athlete_feedback : {}
      const feedback = { ...gammel, coachvideo: { ...markoer, at: new Date().toISOString() } }
      const delt = await delVideoVedSvar({ supabase, analysis, athleteId, feedback })
      showFlash('Videosvaret er sendt til atleten')
      onSendt(delt)
      luk()
    } catch (error) {
      send.disabled = false
      const besked = String(error?.message || error || '')
      status.textContent = /video_coachsvar|video-coachsvar|bucket|relation/i.test(besked)
        ? 'Videosvar kræver Marcs ja til databasen (video_coachsvar). Skriftligt svar virker stadig.'
        : `Kunne ikke sende: ${besked || 'ukendt fejl'}`
      status.style.color = FARVE.rod
    }
  }
  return { luk, rod }
}

// ---------- Atleten ----------
export async function aabnAtletCoachVideo({ analysis, supabase } = {}) {
  const id = analysis?.athlete_feedback?.coachvideo?.id
  if (!id || !supabase) return null
  const { data: row, error } = await supabase.from(COACHVIDEO_TABLE)
    .select('id,analysis_id,video_path,video_mime,duration_ms,focus,athlete_seen_at').eq('id', id).single()
  if (error || !row) throw error || new Error('Videosvaret findes ikke')
  const signed = await supabase.storage.from(COACHVIDEO_BUCKET).createSignedUrl(row.video_path, 600)
  if (signed.error || !signed.data?.signedUrl) throw signed.error || new Error('Videoen kunne ikke hentes')
  const luk = () => { video.pause(); ramme.rod.remove() }
  const ramme = lavRamme('Coachens videosvar', luk)
  const { rod, video } = ramme
  video.controls = true
  video.src = signed.data.signedUrl
  rod.append(el('div', { style: `padding:0.5rem 0.75rem;color:${FARVE.mat};font:0.7rem 'IBM Plex Mono',monospace` }, mmss(row.duration_ms)))
  // Ordre 2970: fokuslinjen går gennem det fælles ordfilter.
  if (deltFokus(row.focus)) rod.append(el('div', { style: `margin:0 0.75rem 1rem;border-left:2px solid ${FARVE.cyan};padding:0.4rem 0.6rem` },
    el('div', { style: `color:${FARVE.cyan};font-size:0.72rem` }, 'Dit fokus til næste sæt'),
    el('div', { style: 'font-size:0.95rem;margin-top:0.2rem' }, row.focus)))
  document.body.append(rod)
  if (!row.athlete_seen_at) supabase.from(COACHVIDEO_TABLE).update({ athlete_seen_at: new Date().toISOString() }).eq('id', row.id).then(() => {}, () => {})
  return { luk, rod }
}
