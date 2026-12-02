// Ordre 2789: "Gem som video". Tale og tegning bages lokalt til én video, kun ved deling. Intet uploades.
import { tegnForm, tilstandVed } from './videoTalesvar.mjs'

export const EKSPORT_FPS = 30
export const EKSPORT_MAX_BREDDE = 720
export const EKSPORT_VIDEOBITRATE = 2_500_000
const TYPER = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']

// mp4 hvis browseren kan, ellers webm. Tom streng, hvis den slet ikke kan optage.
export function vaelgVideotype(isTypeSupported) {
  if (typeof isTypeSupported !== 'function') return ''
  return TYPER.find(t => { try { return isTypeSupported(t) } catch { return false } }) || ''
}

export function videoEndelse(mime) {
  const m = String(mime || '').toLowerCase()
  return m.startsWith('video/mp4') ? 'mp4' : m.startsWith('video/webm') ? 'webm' : ''
}

// Rammernes tider i ms, stigende, fra 0 og aldrig efter videoens slut (talens længde).
export function rammeTider(durationMs, fps = EKSPORT_FPS) {
  const d = Math.max(0, Number(durationMs) || 0)
  const f = Math.max(1, fps)
  const ud = []
  for (let i = 0; i * 1000 <= d * f; i += 1) ud.push(Math.round((i * 1000) / f))
  return ud
}

// Det der skal tegnes i en ramme: videoens tid og de streger, der står.
export function rammeFor(talesvar, ms) {
  const st = tilstandVed(talesvar, ms)
  return { videoTid: st.videoTid, former: st.former }
}

export function eksportMaal(vw, vh, maxBredde = EKSPORT_MAX_BREDDE) {
  const w0 = Math.max(2, Number(vw) || 360), h0 = Math.max(2, Number(vh) || 640)
  const s = Math.min(1, maxBredde / w0)
  const lige = n => Math.max(2, Math.round(n / 2) * 2)
  return { w: lige(w0 * s), h: lige(h0 * s) }
}

export function kanEksportere(env = globalThis) {
  const MR = env.MediaRecorder
  const cvs = env.document?.createElement?.('canvas')
  return Boolean(MR && typeof MR.isTypeSupported === 'function' && vaelgVideotype(t => MR.isTypeSupported(t)) && typeof cvs?.captureStream === 'function')
}

// Ordre 2798: Safari (iPhone) kræver brugertrykket til AudioContext, resume() og audio.play(). Kaldes synkront i klik-handleren,
// før første await, og gives til eksporten. Fejler det, returneres null, og eksporten bruger den gamle vej.
export function forberedLyd({ audioUrl, env = globalThis } = {}) {
  try {
    const AC = env.AudioContext || env.webkitAudioContext
    if (!AC || !env.Audio) return null
    const audio = new env.Audio(); audio.crossOrigin = 'anonymous'; audio.src = audioUrl
    const ac = new AC()
    try { ac.resume?.()?.catch?.(() => {}) } catch { /* gammel vej klarer det */ }
    try { audio.play?.()?.catch?.(() => {}); audio.pause?.(); audio.currentTime = 0 } catch { /* tavs oplåsning mislykkedes */ }
    return { ac, audio }
  } catch { return null }
}

// Afspiller talesvaret i realtid (lyden er uret), tegner video og streger i ét canvas og optager det.
// Kilderne er de samme som afspillerens; intet sendes nogen steder.
export async function eksporterTalesvar({ videoUrl, audioUrl, talesvar, env = globalThis, onFremdrift = () => {}, forberedt = null }) {
  if (!kanEksportere(env)) throw new Error('Din browser kan ikke gemme som video')
  const mime = vaelgVideotype(t => env.MediaRecorder.isTypeSupported(t))
  const doc = env.document
  const video = doc.createElement('video')
  // Ordre 2794: afspilleren har allerede hentet samme adresse uden CORS; browserens cache giver så et svar uden CORS-header, og
  // canvas bliver forurenet. Klippet hentes derfor friskt (kun hentning) og lægges som lokal blob.
  const slipForberedt = () => { try { forberedt?.audio?.pause?.(); forberedt?.ac?.close?.()?.catch?.(() => {}) } catch { /* intet at lukke */ } }
  const klip = await env.fetch(videoUrl, { cache: 'no-store' }).then(r => { if (!r.ok) throw new Error('Videoen kunne ikke hentes'); return r.blob() }).catch(e => { slipForberedt(); throw e })
  const lokalUrl = env.URL.createObjectURL(klip)
  video.muted = true; video.playsInline = true; video.preload = 'auto'; video.src = lokalUrl
  await new Promise((ok, fejl) => { video.onloadedmetadata = ok; video.onerror = () => fejl(new Error('Videoen kunne ikke åbnes')) }).catch(e => { slipForberedt(); env.URL.revokeObjectURL(lokalUrl); throw e })
  const { w, h } = eksportMaal(video.videoWidth, video.videoHeight)
  const canvas = doc.createElement('canvas'); canvas.width = w; canvas.height = h
  const ctx = canvas.getContext('2d')
  let audio = forberedt?.audio, ac = forberedt?.ac
  if (!audio || !ac) { audio = new env.Audio(); audio.crossOrigin = 'anonymous'; audio.src = audioUrl; ac = new (env.AudioContext || env.webkitAudioContext)() }
  const maal = ac.createMediaStreamDestination()
  ac.createMediaElementSource(audio).connect(maal)
  const strom = canvas.captureStream(EKSPORT_FPS)
  for (const t of maal.stream.getAudioTracks()) strom.addTrack(t)
  const recorder = new env.MediaRecorder(strom, { mimeType: mime, videoBitsPerSecond: EKSPORT_VIDEOBITRATE })
  const dele = []
  recorder.ondataavailable = e => { if (e.data?.size) dele.push(e.data) }
  const faerdig = new Promise(ok => { recorder.onstop = ok })
  const tegn = () => {
    const ms = Math.min(talesvar.durationMs, audio.currentTime * 1000)
    const r = rammeFor(talesvar, ms)
    if (Math.abs((video.currentTime || 0) - r.videoTid) > 0.15) { try { video.currentTime = r.videoTid } catch { /* ikke klar */ } }
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h)
    if (video.readyState >= 2) ctx.drawImage(video, 0, 0, w, h)
    for (const f of r.former) tegnForm(ctx, f, w, h)
    onFremdrift(Math.min(1, ms / Math.max(1, talesvar.durationMs)))
  }
  const ryd = () => {
    try { if (recorder.state !== 'inactive') recorder.stop() } catch { /* allerede stoppet */ }
    audio.pause(); video.pause()
    strom.getTracks().forEach(t => t.stop())
    ac.close?.().catch?.(() => {})
  }
  try {
    await ac.resume?.()
    recorder.start(1000)
    await new Promise((ok, fejl) => {
      const slut = () => { clearInterval(tik); clearTimeout(loft); ok() }
      const stop = e => { clearInterval(tik); clearTimeout(loft); fejl(e) }
      const loft = setTimeout(() => stop(new Error('Lyden gik i stå')), talesvar.durationMs + 5000)
      const tik = setInterval(() => {
        const st = tilstandVed(talesvar, Math.min(talesvar.durationMs, audio.currentTime * 1000))
        if (st.spiller && video.paused) video.play().catch(() => {})
        if (!st.spiller && !video.paused) video.pause()
        tegn()
        if (audio.currentTime * 1000 >= talesvar.durationMs) slut()
      }, 1000 / EKSPORT_FPS)
      audio.addEventListener('ended', slut)
      audio.addEventListener('error', () => stop(new Error('Lyden kunne ikke afspilles')))
      audio.play().catch(stop)
    })
    tegn()
    ryd()
    await faerdig
  } catch (error) {
    ryd()
    video.removeAttribute('src'); env.URL.revokeObjectURL(lokalUrl)
    throw error
  }
  const blob = new Blob(dele, { type: mime.split(';')[0] })
  video.removeAttribute('src'); env.URL.revokeObjectURL(lokalUrl)
  return { blob, mime: blob.type, endelse: videoEndelse(mime) }
}

// Del med fil hvis telefonen kan, ellers download.
export async function delEllerGem(blob, endelse, env = globalThis, navn = 'coachens-gennemgang') {
  const filnavn = `${navn}.${endelse || 'webm'}`
  const fil = new env.File([blob], filnavn, { type: blob.type })
  if (env.navigator?.canShare?.({ files: [fil] }) && env.navigator.share) {
    try { await env.navigator.share({ files: [fil], title: 'Coachens gennemgang' }); return 'delt' } catch (e) { if (e?.name === 'AbortError') return 'afbrudt' }
  }
  const url = env.URL.createObjectURL(blob)
  const a = env.document.createElement('a'); a.href = url; a.download = filnavn
  env.document.body.append(a); a.click(); a.remove()
  setTimeout(() => env.URL.revokeObjectURL(url), 30000)
  return 'hentet'
}
