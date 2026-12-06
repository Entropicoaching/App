// Ordre 2764: coachens optag-tilstand og atletens afspilning af et talesvar (tale og tegning oven på atletens video).
// Ren DOM uden React, indlæses først ved tryk (import() i knappen), så de låste prøve-loadere ikke ser en ny import.
import {
  TALESVAR_BITRATE, TALESVAR_BUCKET, TALESVAR_FOKUS_MAX, TALESVAR_MAX_BYTES, TALESVAR_MAX_MS, TALESVAR_TABLE,
  delVideoVedSvar, grundLydtype, kanDeleVedSvar, lavOptager, talesvarSti, tegnForm, tilstandVed, vaelgLydtype,
} from './videoTalesvar.mjs'
import { vedVideoFejl } from './videoFejl2800.mjs'
import { deltFokus } from './athlete/atletDeltTekst.mjs'
import { delEllerGem, eksporterTalesvar, forberedLyd, kanEksportere } from './videoTalesvarEksport.mjs'

export const FARVE = { bg: '#0b0b09', panel: '#141410', tekst: '#edeae2', mat: '#7a7770', cyan: '#67dff5', guld: '#c8923a', rod: '#d77a6a' }
const knapStil = `min-height:44px;padding:0 0.8rem;border:1px solid rgba(237,234,226,0.16);background:${FARVE.panel};color:${FARVE.tekst};font:600 0.78rem 'IBM Plex Sans',sans-serif;cursor:pointer`

export function mmss(ms) {
  const s = Math.max(0, Math.round((Number(ms) || 0) / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export function el(tag, attrs = {}, ...born) {
  const node = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'style') node.style.cssText = v
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v)
    else if (v != null) node.setAttribute(k, v)
  }
  for (const b of born) if (b != null) node.append(b)
  return node
}

export function knap(tekst, onclick, ekstra = '') {
  return el('button', { type: 'button', style: knapStil + ';' + ekstra, onclick }, tekst)
}

function lavRamme(titel, onLuk) {
  const rod = el('div', { role: 'dialog', 'aria-label': titel, 'data-talesvar': '2764',
    style: `position:fixed;inset:0;z-index:2147483000;background:${FARVE.bg};color:${FARVE.tekst};display:block;overflow-y:auto;overflow-x:hidden;font-family:'IBM Plex Sans',sans-serif` })
  const top = el('div', { style: 'display:flex;justify-content:space-between;align-items:center;gap:0.5rem;padding:0.6rem 0.75rem' },
    el('div', { style: 'font-weight:600;font-size:0.9rem;min-width:0' }, titel),
    knap('Luk', () => onLuk(), 'min-width:64px'))
  const scene = el('div', { style: 'position:relative;width:100%;background:#000;touch-action:none' })
  const video = el('video', { playsinline: '', muted: '', preload: 'auto', style: 'display:block;width:100%;max-height:52vh;object-fit:contain;background:#000' })
  video.muted = true
  const canvas = el('canvas', { style: 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none' })
  scene.append(video, canvas)
  const fejl = el('div', { role: 'alert', hidden: '', style: `padding:0.5rem 0.75rem;color:${FARVE.rod};font-size:0.82rem` })
  vedVideoFejl(video, fejl)
  rod.append(top, scene, fejl)
  return { rod, scene, video, canvas }
}

// Tegneflade over videoen: tegner i forhold til det viste billede (0..1), så atleten ser samme sted på sin skærm.
function maalCanvas(canvas, video) {
  const r = canvas.getBoundingClientRect()
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  canvas.width = Math.max(1, Math.round(r.width * dpr)); canvas.height = Math.max(1, Math.round(r.height * dpr))
  const vw = video.videoWidth || r.width, vh = video.videoHeight || r.height
  const skala = Math.min(r.width / vw, r.height / vh) || 1
  const w = vw * skala, h = vh * skala
  return { dpr, x: (r.width - w) / 2, y: (r.height - h) / 2, w, h, r }
}

function tegnAlle(canvas, video, former) {
  const m = maalCanvas(canvas, video)
  const ctx = canvas.getContext('2d')
  if (!ctx) return m
  ctx.setTransform(m.dpr, 0, 0, m.dpr, 0, 0)
  ctx.clearRect(0, 0, m.r.width, m.r.height)
  ctx.save(); ctx.translate(m.x, m.y)
  for (const f of former) tegnForm(ctx, f, m.w, m.h)
  ctx.restore()
  return m
}

// Afspiller: lyden er uret; videoen følger tilstandVed(). Bruges både til coachens forhåndsvisning og hos atleten.
export function lavAfspiller({ video, canvas, audioUrl, talesvar, onSlut }) {
  const audio = new Audio()
  audio.preload = 'auto'
  audio.src = audioUrl
  let raf = 0
  const varighed = talesvar.durationMs
  const tik = () => {
    const ms = Math.min(varighed, audio.currentTime * 1000)
    const st = tilstandVed(talesvar, ms)
    if (Math.abs((video.currentTime || 0) - st.videoTid) > (st.spiller ? 0.3 : 0.04)) {
      try { video.currentTime = st.videoTid } catch { /* ikke klar endnu */ }
    }
    if (st.spiller && video.paused && !audio.paused) video.play().catch(() => {})
    if ((!st.spiller || audio.paused) && !video.paused) video.pause()
    tegnAlle(canvas, video, st.former)
    if (!audio.paused && !audio.ended) raf = requestAnimationFrame(tik)
  }
  audio.addEventListener('play', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(tik) })
  audio.addEventListener('pause', () => { cancelAnimationFrame(raf); tik() })
  audio.addEventListener('seeked', () => tik())
  audio.addEventListener('ended', () => { cancelAnimationFrame(raf); tik(); onSlut?.() })
  return {
    audio,
    spil: () => audio.play(),
    pause: () => audio.pause(),
    vis: ms => { audio.currentTime = ms / 1000; tik() },
    stop: () => { cancelAnimationFrame(raf); audio.pause(); audio.removeAttribute('src') },
  }
}

// Atletens klip: videolageret (R2) først, når det er slået til, ellers Supabase-lageret. Samme vej som openAwaitingAnalysisVideo.
export async function hentVideoUrl({ supabase, videoPath, bucket = 'videocoach-uploads' }) {
  if (!videoPath) throw new Error('Der er ingen video på denne måling')
  if (import.meta.env?.VITE_VIDEOLAGER_URL) {
    const lager = await import('./videolager/klient.js')
    const base = lager.videolagerUrl()
    const url = base ? await lager.hentFraVideolager({ base, videoPath,
      token: (await supabase.auth.getSession()).data?.session?.access_token }).catch(() => null) : null
    if (url) return url
  }
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(videoPath, 600)
  if (error || !data?.signedUrl) throw error || new Error('Videoen kunne ikke hentes')
  return data.signedUrl
}

// Ordre 2789: "Gem som video" lokalt. Knappen findes ikke, hvis browseren ikke kan optage.
function lavGemKnap({ videoUrl, audioUrl, talesvar, status }) {
  if (!kanEksportere()) return null
  const k = knap('Gem som video', async () => {
    // Ordre 2798: lyd oplåses synkront i selve trykket (iPhone), før første await.
    const forberedt = forberedLyd({ audioUrl })
    k.disabled = true; const gammel = k.textContent; k.textContent = 'Gemmer…'
    try {
      const ud = await eksporterTalesvar({ videoUrl, audioUrl, talesvar, forberedt, onFremdrift: p => { k.textContent = `Gemmer ${Math.round(p * 100)} %` } })
      if (!ud.blob.size) throw new Error('Videoen blev tom')
      const r = await delEllerGem(ud.blob, ud.endelse)
      if (status) { status.style.color = FARVE.mat; status.textContent = r === 'afbrudt' ? 'Ikke gemt.' : 'Videoen er gemt på din telefon. Intet er sendt til serveren.' }
    } catch (error) {
      if (status) { status.textContent = `Kunne ikke gemme som video: ${error?.message || 'ukendt fejl'}`; status.style.color = FARVE.rod }
    } finally { k.disabled = false; k.textContent = gammel }
  }, 'min-width:120px')
  k.setAttribute('data-gem-video', '2789')
  return k
}

// ---------- Coachen ----------
export async function aabnCoachTalesvar({ analysis, athleteId, videoUrl, supabase, showFlash = () => {}, onSendt = () => {}, mediaDevices, MediaRecorderImpl } = {}) {
  const md = mediaDevices || navigator.mediaDevices
  const MR = MediaRecorderImpl || globalThis.MediaRecorder
  let stream = null, recorder = null, chunks = [], blob = null, resultat = null, afspiller = null, lukket = false
  const optager = lavOptager(() => performance.now())
  const former = []
  let vaerktoej = 'pen', tegner = null, stopTimer = 0

  const luk = () => {
    lukket = true
    clearTimeout(stopTimer)
    try { recorder?.state === 'recording' && recorder.stop() } catch {}
    stream?.getTracks().forEach(t => t.stop())
    afspiller?.stop()
    ramme.rod.remove()
  }
  const ramme = lavRamme('Tal og tegn over videoen', luk)
  const { rod, scene, video, canvas } = ramme
  video.src = videoUrl
  canvas.style.pointerEvents = 'auto'

  const info = el('div', { style: `padding:0.4rem 0.75rem;color:${FARVE.mat};font:0.7rem 'IBM Plex Mono',monospace` },
    [analysis?.lift, analysis?.load_kg != null ? `${analysis.load_kg} kg` : '', analysis?.reps_count ? `${analysis.reps_count} reps` : '', analysis?.rpe != null ? `RPE ${analysis.rpe}` : '']
      .filter(Boolean).join(' · '))
  const status = el('div', { 'aria-live': 'polite', style: `padding:0 0.75rem;color:${FARVE.cyan};font-size:0.78rem;min-height:1.2em` }, 'Tryk Start, og tal mens du spiller, fryser og tegner.')
  const scrub = el('input', { type: 'range', min: '0', max: '1000', value: '0', 'aria-label': 'Spol i videoen', style: 'width:100%;margin:0' })
  const rk1 = el('div', { style: 'display:flex;gap:0.4rem;flex-wrap:wrap;padding:0.5rem 0.75rem' })
  const rk2 = el('div', { style: 'display:flex;gap:0.4rem;flex-wrap:wrap;padding:0 0.75rem 0.5rem' })
  const fokus = el('input', { type: 'text', maxlength: String(TALESVAR_FOKUS_MAX), placeholder: 'Ét fokus til næste sæt, fx Brystet op ud af hullet', 'aria-label': 'Fokus til næste sæt',
    style: `width:100%;box-sizing:border-box;min-height:44px;border:1px solid rgba(237,234,226,0.12);background:${FARVE.panel};color:${FARVE.tekst};padding:0 0.6rem;font-size:0.85rem` })
  const fokusBoks = el('label', { style: 'display:grid;gap:0.3rem;padding:0 0.75rem 0.6rem' }, el('span', { style: `color:${FARVE.cyan};font-size:0.72rem` }, 'Fokus til næste sæt'), fokus)
  const rk3 = el('div', { style: 'display:flex;gap:0.4rem;flex-wrap:wrap;padding:0 0.75rem 1rem' })

  const log = (k, data) => optager.optager && optager.log(k, data)
  const playKnap = knap('Spil', () => { video.paused ? video.play().catch(() => {}) : video.pause() })
  const frysKnap = knap('Frys', () => { video.pause(); log('frys', { v: video.currentTime }) })
  const tilbage = knap('−0,1 s', () => { video.pause(); video.currentTime = Math.max(0, video.currentTime - 0.1) })
  const frem = knap('+0,1 s', () => { video.pause(); video.currentTime = Math.min(video.duration || 0, video.currentTime + 0.1) })
  const vaerktoejKnapper = {}
  const vaelg = navn => { vaerktoej = navn; for (const [k, b] of Object.entries(vaerktoejKnapper)) b.style.borderColor = k === navn ? FARVE.cyan : 'rgba(237,234,226,0.16)' }
  for (const [k, t] of [['pen', 'Tegn'], ['pil', 'Pil'], ['linje', 'Linje']]) vaerktoejKnapper[k] = knap(t, () => vaelg(k))
  const ryd = knap('Ryd', () => { former.length = 0; log('ryd'); tegnAlle(canvas, video, former) })
  const startKnap = knap('Start', () => start(), `border-color:${FARVE.rod};color:${FARVE.rod}`)
  const stopKnap = knap('Stop', () => stop())
  stopKnap.disabled = true
  const vis = knap('Se forhåndsvisning', () => forhaand())
  const send = knap('Send til atleten', () => sendNu(), `background:${FARVE.cyan};color:#0b0b09;border-color:${FARVE.cyan}`)
  vis.disabled = true; send.disabled = true
  rk1.append(playKnap, frysKnap, tilbage, frem)
  rk2.append(vaerktoejKnapper.pen, vaerktoejKnapper.pil, vaerktoejKnapper.linje, ryd)
  rk3.append(startKnap, stopKnap, vis, send)
  rod.append(el('div', { style: 'padding:0 0.75rem' }, scrub), info, rk1, rk2, status, fokusBoks, rk3)
  vaelg('pen')
  document.body.append(rod)

  video.addEventListener('play', () => { playKnap.textContent = 'Pause'; former.length = 0; tegnAlle(canvas, video, former); log('spil', { v: video.currentTime }) })
  video.addEventListener('pause', () => { playKnap.textContent = 'Spil'; log('pause', { v: video.currentTime }) })
  video.addEventListener('seeked', () => { if (video.paused) log('spol', { v: video.currentTime }) })
  video.addEventListener('timeupdate', () => { if (video.duration) scrub.value = String(Math.round((video.currentTime / video.duration) * 1000)) })
  video.addEventListener('loadedmetadata', () => tegnAlle(canvas, video, former))
  scrub.addEventListener('input', () => { if (video.duration) { video.pause(); video.currentTime = (Number(scrub.value) / 1000) * video.duration } })

  const punkt = ev => {
    const m = maalCanvas(canvas, video)
    const x = (ev.clientX - m.r.left - m.x) / m.w, y = (ev.clientY - m.r.top - m.y) / m.h
    return [Math.min(1, Math.max(0, x)), Math.min(1, Math.max(0, y))]
  }
  canvas.addEventListener('pointerdown', ev => { ev.preventDefault(); if (!video.paused) video.pause(); tegner = { k: vaerktoej, p: [punkt(ev)] }; canvas.setPointerCapture?.(ev.pointerId) })
  canvas.addEventListener('pointermove', ev => {
    if (!tegner) return
    if (tegner.k === 'pen') tegner.p.push(punkt(ev)); else tegner.p[1] = punkt(ev)
    tegnAlle(canvas, video, tegner.p.length > 1 ? [...former, tegner] : former)
  })
  const slut = () => {
    if (!tegner) return
    if (tegner.p.length > 1) { former.push(tegner); log(tegner.k, { p: tegner.p, v: video.currentTime }) }
    tegner = null; tegnAlle(canvas, video, former)
  }
  canvas.addEventListener('pointerup', slut); canvas.addEventListener('pointercancel', slut)

  async function start() {
    if (!md?.getUserMedia || !MR) { status.textContent = 'Telefonen kan ikke optage lyd her.'; return }
    try { stream = await md.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }) }
    catch { status.textContent = 'Mikrofonen blev ikke tilladt.'; return }
    if (lukket) { stream.getTracks().forEach(t => t.stop()); return }
    const mimeType = vaelgLydtype(t => MR.isTypeSupported?.(t))
    chunks = []
    recorder = new MR(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: TALESVAR_BITRATE })
    recorder.ondataavailable = e => { if (e.data?.size) chunks.push(e.data) }
    recorder.onstop = () => {
      if (lukket || !resultat) return
      blob = new Blob(chunks, { type: grundLydtype(recorder.mimeType || mimeType || chunks[0]?.type) })
      stream?.getTracks().forEach(t => t.stop())
      vis.disabled = false; send.disabled = blob.size > TALESVAR_MAX_BYTES
      status.textContent = `Optaget ${mmss(resultat.durationMs)}, ${Math.round(blob.size / 1024)} kB. Se forhåndsvisning eller send.`
    }
    former.length = 0; tegnAlle(canvas, video, former)
    optager.start()
    optager.log(video.paused ? 'frys' : 'spil', { v: video.currentTime })
    recorder.start(1000)
    startKnap.disabled = true; stopKnap.disabled = false; vis.disabled = true; send.disabled = true
    status.textContent = 'Optager. Spil, frys, tegn og tal. Stop når du er færdig (højst 5 min).'
    stopTimer = setTimeout(() => stop(), TALESVAR_MAX_MS)
  }

  function stop() {
    if (!optager.optager) return
    clearTimeout(stopTimer)
    resultat = optager.stop(fokus.value)
    video.pause()
    try { recorder.stop() } catch {}
    startKnap.disabled = false; stopKnap.disabled = true
  }

  let gemKnap = null
  function forhaand() {
    if (!blob || !resultat) return
    afspiller?.stop()
    resultat = { ...resultat, fokus: fokus.value.trim().slice(0, TALESVAR_FOKUS_MAX) }
    canvas.style.pointerEvents = 'none'
    const lydUrl = URL.createObjectURL(blob)
    if (!gemKnap) { gemKnap = lavGemKnap({ videoUrl, audioUrl: lydUrl, talesvar: resultat, status }); if (gemKnap) send.before(gemKnap) }
    afspiller = lavAfspiller({ video, canvas, audioUrl: lydUrl, talesvar: resultat, onSlut: () => { canvas.style.pointerEvents = 'auto'; status.textContent = 'Forhåndsvisning færdig.' } })
    afspiller.vis(0); afspiller.spil().catch(() => {})
    status.textContent = 'Forhåndsvisning: sådan ser atleten det.'
  }

  async function sendNu() {
    if (!blob || !resultat || !supabase) return
    send.disabled = true; status.textContent = 'Sender…'
    const id = globalThis.crypto?.randomUUID?.()
    const mime = grundLydtype(blob.type)
    const sti = talesvarSti({ athleteId, analysisId: analysis.id, id, mime })
    const fokusTekst = fokus.value.trim().slice(0, TALESVAR_FOKUS_MAX)
    try {
      if (!sti) throw new Error('Lydtypen kan ikke gemmes')
      if (!kanDeleVedSvar(analysis)) throw new Error('Godkend målingen først, så kan svaret deles med atleten')
      const up = await supabase.storage.from(TALESVAR_BUCKET).upload(sti, blob, { contentType: mime, upsert: false })
      if (up.error) throw up.error
      const row = { id, analysis_id: analysis.id, athlete_id: athleteId, lift: analysis.lift || null, video_path: analysis.video_path, audio_path: sti, audio_mime: mime,
        duration_ms: Math.max(1000, resultat.durationMs), events: resultat.events, focus: fokusTekst || null }
      const ins = await supabase.from(TALESVAR_TABLE).insert(row).select('id').single()
      if (ins.error) throw ins.error
      const gammel = analysis.athlete_feedback && typeof analysis.athlete_feedback === 'object' ? analysis.athlete_feedback : {}
      const feedback = { ...gammel, talesvar: { id, duration_ms: row.duration_ms, focus: fokusTekst || null, at: new Date().toISOString() } }
      const delt = await delVideoVedSvar({ supabase, analysis, athleteId, feedback })
      showFlash('Gennemgangen er sendt til atleten')
      onSendt(delt)
      luk()
    } catch (error) {
      send.disabled = false
      const besked = String(error?.message || error || '')
      status.textContent = /video_talesvar|video-talesvar|bucket|relation/i.test(besked)
        ? 'Tale og tegning kræver Marcs ja til databasen (video_talesvar). Skriftligt svar virker stadig.'
        : `Kunne ikke sende: ${besked || 'ukendt fejl'}`
      status.style.color = FARVE.rod
    }
  }
  return { luk, rod }
}

// ---------- Atleten ----------
export async function aabnAtletTalesvar({ analysis, supabase, videoBucket = 'videocoach-uploads' } = {}) {
  const id = analysis?.athlete_feedback?.talesvar?.id
  if (!id || !supabase) return null
  const { data: row, error } = await supabase.from(TALESVAR_TABLE)
    .select('id,analysis_id,video_path,audio_path,audio_mime,duration_ms,events,focus,athlete_seen_at').eq('id', id).single()
  if (error || !row) throw error || new Error('Gennemgangen findes ikke')
  const [lyd, videoUrl] = await Promise.all([
    supabase.storage.from(TALESVAR_BUCKET).createSignedUrl(row.audio_path, 600),
    // Atletens RPC har ikke video_path med; stien står på talesvar-rækken.
    hentVideoUrl({ supabase, videoPath: row.video_path, bucket: videoBucket }),
  ])
  if (lyd.error || !lyd.data?.signedUrl) throw lyd.error || new Error('Lyden kunne ikke hentes')
  let afspiller = null
  const luk = () => { afspiller?.stop(); ramme.rod.remove() }
  const ramme = lavRamme('Coachens gennemgang', luk)
  const { rod, video, canvas } = ramme
  video.src = videoUrl
  const talesvar = { durationMs: row.duration_ms, events: Array.isArray(row.events) ? row.events : [] }
  afspiller = lavAfspiller({ video, canvas, audioUrl: lyd.data.signedUrl, talesvar, onSlut: () => { spil.textContent = 'Se igen' } })
  const tid = el('div', { style: `color:${FARVE.mat};font:0.7rem 'IBM Plex Mono',monospace` }, mmss(row.duration_ms))
  const spil = knap('Afspil', () => { afspiller.audio.paused ? afspiller.spil().catch(() => {}) : afspiller.pause() }, `background:${FARVE.cyan};color:#0b0b09;border-color:${FARVE.cyan};min-width:120px`)
  afspiller.audio.addEventListener('play', () => { spil.textContent = 'Pause' })
  afspiller.audio.addEventListener('pause', () => { if (!afspiller.audio.ended) spil.textContent = 'Afspil' })
  afspiller.audio.addEventListener('timeupdate', () => { tid.textContent = `${mmss(afspiller.audio.currentTime * 1000)} / ${mmss(row.duration_ms)}` })
  const gemStatus = el('div', { style: `color:${FARVE.mat};font-size:0.75rem;padding:0 0.75rem` })
  const gem = lavGemKnap({ videoUrl, audioUrl: lyd.data.signedUrl, talesvar, status: gemStatus })
  rod.append(el('div', { style: 'display:flex;align-items:center;gap:0.7rem;padding:0.6rem 0.75rem;flex-wrap:wrap' }, spil, gem, tid), gemStatus)
  // Ordre 2970: fokuslinjen går gennem det fælles ordfilter.
  if (deltFokus(row.focus)) rod.append(el('div', { style: `margin:0 0.75rem 1rem;border-left:2px solid ${FARVE.cyan};padding:0.4rem 0.6rem` },
    el('div', { style: `color:${FARVE.cyan};font-size:0.72rem` }, 'Dit fokus til næste sæt'),
    el('div', { style: 'font-size:0.95rem;margin-top:0.2rem' }, row.focus)))
  document.body.append(rod)
  video.addEventListener('loadedmetadata', () => afspiller.vis(0))
  if (!row.athlete_seen_at) supabase.from(TALESVAR_TABLE).update({ athlete_seen_at: new Date().toISOString() }).eq('id', row.id).then(() => {}, () => {})
  return { luk, rod }
}
