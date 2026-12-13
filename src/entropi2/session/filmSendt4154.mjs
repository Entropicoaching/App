// Ordre 4154: "Film sættet" fra passet hele vejen. Passet skriver hvilket sæt der filmes; videosiden
// (public/vcFilmFraPas.mjs, samme nøgler) vælger øvelsen ud fra det og skriver, når klippet er sendt.
// Passet viser så "Video sendt til coach" ved øvelsen. Kun lokal markering på telefonen; ingen server.
export const FILM_SAET_KEY = 'entropi_film_saet'
export const FILM_SENDT_KEY = 'entropi_film_sendt'
const SENDT_HOLD_MS = 18 * 60 * 60 * 1000

const laes = (storage, key) => {
  try { return JSON.parse(storage?.getItem(key) || 'null') } catch { return null }
}
const skriv = (storage, key, value) => {
  try { storage?.setItem(key, JSON.stringify(value)); return true } catch { return false }
}

export function gemFilmSaet(storage, { athleteId, sessionId, exerciseId, exerciseName, setNumber } = {}, nu = Date.now()) {
  if (!exerciseId) return false
  return skriv(storage, FILM_SAET_KEY, { athleteId: athleteId ?? null, sessionId: sessionId ?? null, exerciseId,
    exerciseName: exerciseName || '', setNumber: Number(setNumber) || null, at: nu })
}

// Sætnumre (stigende) for øvelsen i dette pas, sendt de sidste 18 timer.
export function sendteSaet(storage, { athleteId, sessionId, exerciseId } = {}, nu = Date.now()) {
  const liste = laes(storage, FILM_SENDT_KEY)
  if (!Array.isArray(liste) || !exerciseId) return []
  const numre = liste.filter(r => r && r.exerciseId === exerciseId && (r.athleteId ?? null) === (athleteId ?? null) &&
    (r.sessionId ?? null) === (sessionId ?? null) && nu - Number(r.at) < SENDT_HOLD_MS && Number(r.at) <= nu)
    .map(r => Number(r.setNumber)).filter(n => Number.isInteger(n) && n > 0)
  return [...new Set(numre)].sort((a, b) => a - b)
}

export function sendtTekst(numre) {
  if (!numre?.length) return ''
  return `Video sendt til coach ✓ · sæt ${numre.join(', ')}`
}
