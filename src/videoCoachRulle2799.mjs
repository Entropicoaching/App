// Ordre 2799: coachens korte video fra kamerarullen. En iPhone giver .MOV (video/quicktime) og ofte store klip.
// Marc 1. dec.: "det skal ikke være det samme som atleterne sender over da det koster mange penge hvis filen blvier for stor".
// Derfor trykkes quicktime og for store filer ned til 720p og 1,5 Mbps, og resultatet gemmes som mp4 (eller webm, hvor mp4 ikke kan optages).
// Bucketens typer ændres ikke: quicktime når aldrig lageret.
import {
  COACHVIDEO_AUDIO_BITRATE, COACHVIDEO_BITRATE, COACHVIDEO_MAX_BYTES, COACHVIDEO_MAX_HOEJDE, COACHVIDEO_MAX_MS,
  COACHVIDEO_TYPER, grundVideotype, tjekValgtFil,
} from './videoCoachvideo.mjs'
import { compressVideo2 } from './videoCompression2.mjs'

export const RULLE_PROFIL = Object.freeze({ videoBitsPerSecond: COACHVIDEO_BITRATE, audioBitsPerSecond: COACHVIDEO_AUDIO_BITRATE })

// 720p: højden højst 720 (telefonen holdes stående), bredden højst 1280, lige tal til kodeken.
export function dimensions720(width, height) {
  if (![width, height].every(n => Number.isFinite(n) && n > 0)) throw Error('Ugyldige videomaal')
  const scale = Math.min(1, COACHVIDEO_MAX_HOEJDE / height, 1280 / width)
  return { width: Math.max(2, Math.floor(width * scale / 2) * 2), height: Math.max(2, Math.floor(height * scale / 2) * 2) }
}

// Første tjek, før noget trykkes ned: kun video, og højst 60 s. Størrelsen afgøres bagefter.
export function tjekRulleFil(file, durationSec) {
  if (!file) return { ok: false, fejl: 'Vælg en video.' }
  if (!/^video\//i.test(String(file.type || ''))) return { ok: false, fejl: 'Vælg en video fra kamerarullen.' }
  if (Number.isFinite(durationSec) && durationSec * 1000 > COACHVIDEO_MAX_MS + 500) {
    return { ok: false, fejl: `Videoen er ${Math.round(durationSec)} sekunder. Vælg et kortere klip, højst ${COACHVIDEO_MAX_MS / 1000} sekunder.` }
  }
  return { ok: true, fejl: '' }
}

// Skal filen trykkes ned? Alt der ikke allerede er webm/mp4 under loftet.
export function skalTrykkesNed(file) {
  return !COACHVIDEO_TYPER.includes(grundVideotype(file?.type)) || Number(file?.size) > COACHVIDEO_MAX_BYTES
}

// Tryk ned med compressVideo2 (60 s, 720p, 1,5 Mbps) og afvis, hvis resultatet stadig er for stort.
// Kan filen ikke afkodes, gives samme danske besked som i videocoach.html.
export async function trykRulleFilNed({ file, video, durationSec, media, clock, signal }) {
  try {
    const ud = await compressVideo2({ video, start: 0, end: durationSec, media, clock, signal,
      options: { maxSeconds: COACHVIDEO_MAX_MS / 1000, profile: RULLE_PROFIL, dims: dimensions720 } })
    const tjek = tjekValgtFil(ud, durationSec)
    if (!tjek.ok) return { ok: false, fejl: `Videoen er stadig for stor efter nedtrykning. ${tjek.fejl}`, file: null }
    return { ok: true, fejl: '', file: ud }
  } catch (error) {
    if (signal?.aborted) return { ok: false, fejl: 'Nedtrykningen blev afbrudt.', file: null }
    return { ok: false, fejl: 'Formatet understøttes ikke på denne enhed (typisk HEVC). Optag i "Mest kompatibel"/H.264 (iPhone: Indstillinger > Kamera > Formater) og prøv igen.', file: null }
  }
}
