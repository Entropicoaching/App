// Ordre 2784: coachens korte videosvar (tredje svarform ved siden af skrift og tale med tegning).
// Marc 1. dec.: "den ikke skal være så lang ... det koster mange penge hvis filen blvier for stor".
// Derfor: loft 60 s, 720p eller mindre, ca. 1,5 Mbps (ca. 11 MB), og aldrig den samme sti som atleternes uploads.

export const COACHVIDEO_MAX_MS = 60 * 1000
export const COACHVIDEO_BITRATE = 1500000
export const COACHVIDEO_AUDIO_BITRATE = 64000
export const COACHVIDEO_MAX_HOEJDE = 720
export const COACHVIDEO_MAX_BYTES = 15 * 1024 * 1024
export const COACHVIDEO_FOKUS_MAX = 140
export const COACHVIDEO_BUCKET = 'video-coachsvar'
export const COACHVIDEO_TABLE = 'video_coachsvar'

// Rækkefølge: H.264/AAC i mp4 først (afspilles pålideligt på atletens iPhone), webm sidst (Chrome, Android uden mp4).
const MIME_KANDIDATER = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm']
export const COACHVIDEO_TYPER = ['video/webm', 'video/mp4']

export function vaelgVideotype(isTypeSupported) {
  if (typeof isTypeSupported !== 'function') return ''
  return MIME_KANDIDATER.find(type => { try { return isTypeSupported(type) } catch { return false } }) || ''
}

export function grundVideotype(mime) {
  return String(mime || '').split(';')[0].trim()
}

export function videoEndelse(mime) {
  const base = grundVideotype(mime)
  if (base === 'video/webm') return 'webm'
  if (base === 'video/mp4') return 'mp4'
  return ''
}

// Lagerets sti: <athlete_id>/<analysis_id>/<id>.<webm|mp4>, egen bucket og aldrig atletens videocoach-uploads.
export function coachvideoSti({ athleteId, analysisId, id, mime }) {
  const ext = videoEndelse(mime)
  if (!athleteId || !analysisId || !id || !ext) return ''
  return `${athleteId}/${analysisId}/${id}.${ext}`
}

// Forventet størrelse: video og lyd samlet. 60 s ved 1,5 Mbps + 64 kbps er ca. 11,7 MB.
export function anslaaCoachvideoBytes(durationMs, bitrate = COACHVIDEO_BITRATE + COACHVIDEO_AUDIO_BITRATE) {
  return Math.round((Math.max(0, Number(durationMs) || 0) / 1000) * (bitrate / 8))
}

// Kameraets krav: 720p eller mindre. Telefonen holdes stående, så højden er den lange side.
export function kameraKrav() {
  return {
    audio: { echoCancellation: true, noiseSuppression: true },
    video: { facingMode: 'user', height: { ideal: COACHVIDEO_MAX_HOEJDE, max: COACHVIDEO_MAX_HOEJDE }, frameRate: { ideal: 30, max: 30 } },
  }
}

// Filvalg fra kamerarullen: afvis over grænsen med dansk tekst. Længden kendes først, når klippet er læst ind.
export function tjekValgtFil(file, durationSec) {
  if (!file) return { ok: false, fejl: 'Vælg en video.' }
  if (!COACHVIDEO_TYPER.includes(grundVideotype(file.type))) return { ok: false, fejl: 'Videoen skal være webm eller mp4.' }
  if (Number(file.size) > COACHVIDEO_MAX_BYTES) {
    return { ok: false, fejl: `Videoen er ${Math.round(file.size / 1048576)} MB. Højst ${Math.round(COACHVIDEO_MAX_BYTES / 1048576)} MB og ${COACHVIDEO_MAX_MS / 1000} sekunder. Optag en kortere video her i stedet.` }
  }
  if (Number.isFinite(durationSec) && durationSec * 1000 > COACHVIDEO_MAX_MS + 500) {
    return { ok: false, fejl: `Videoen er ${Math.round(durationSec)} sekunder. Højst ${COACHVIDEO_MAX_MS / 1000} sekunder. Optag en kortere video her i stedet.` }
  }
  return { ok: true, fejl: '' }
}

// Varigheden fra en kamerarulle-fil i hele millisekunder, eller null, når den ikke kan findes (Infinity, NaN, 0).
export function varighedMsFraSek(sek) {
  const s = Number(sek)
  return Number.isFinite(s) && s > 0 ? Math.round(s * 1000) : null
}

export function tjekOptagelse({ bytes, durationMs }) {
  if (Number(bytes) > COACHVIDEO_MAX_BYTES) return { ok: false, fejl: 'Videoen blev for stor. Optag en kortere.' }
  if (!Number.isFinite(Number(durationMs))) return { ok: false, fejl: 'Videoens længde kunne ikke læses. Vælg en anden eller optag her.' }
  if (!(Number(durationMs) >= 1000)) return { ok: false, fejl: 'Videoen er under 1 sekund.' }
  return { ok: true, fejl: '' }
}

// Markøren i athlete_feedback (jsonb, ingen regel på nøgler), samme tanke som talesvar.
export function coachvideoMarkoer({ id, durationMs, fokus }) {
  const f = String(fokus || '').trim().slice(0, COACHVIDEO_FOKUS_MAX)
  return { id, duration_ms: Math.max(1000, Math.min(COACHVIDEO_MAX_MS, Math.round(Number(durationMs) || 0))), focus: f || null }
}

export function laesCoachvideo(feedback) {
  const c = feedback && typeof feedback === 'object' ? feedback.coachvideo : null
  return c && typeof c === 'object' && typeof c.id === 'string' && c.id ? c : null
}
