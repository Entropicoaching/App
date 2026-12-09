// Ordre 3380a (migrationspakke uge 50, kørt i prod 8. dec.): unikke nøgler giver 23505, når rækken allerede er landet.
// readiness_logs (athlete_id, logged_date) og meet_results (athlete_id, meet_date, entered_by) har nu én række pr. dag,
// og messages og meal_logs får klientens eget uuid som id (F7). Et genforsøg efter et sent svar sender samme id igen,
// Postgres afviser det med 23505, og appen behandler det som gemt, ligesom måltidskøen (maaltidKoe.mjs) og sætkøen.
export const erDublet = error => error?.code === '23505' || /duplicate key/i.test(String(error?.message ?? ''))

function nytId() {
  try { if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID() } catch { /* ældre browser */ }
  const hex = Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16))
  hex[12] = '4'
  hex[16] = '89ab'[Math.floor(Math.random() * 4)]
  const s = hex.join('')
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`
}

// Samme afsendelse (samme nøgle) får samme id, indtil den er afgjort. En fejlet afsendelse beholder id'et, så
// atletens næste tryk genbruger det; når rækken er landet (svar uden fejl eller 23505), frigives id'et.
const ventende = new Map()

export async function indsaetMedEgetId(noegle, indsaet) {
  if (!ventende.has(noegle)) ventende.set(noegle, nytId())
  const id = ventende.get(noegle)
  const svar = await indsaet(id)
  // Et svar uden { error }-form sendes uændret videre, så runGuardedWrite stadig kalder det en fejl.
  if (!svar || typeof svar !== 'object') return svar
  if (!svar.error || erDublet(svar.error)) {
    ventende.delete(noegle)
    return { ...svar, error: null }
  }
  return svar
}
