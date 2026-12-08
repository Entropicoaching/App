// Ordre 2980: skriver atletens vurdering af passet (sessions.athlete_rating og athlete_comment) samme vej som
// saveFeedback i AthleteView, men uden at røre AthleteView. Klienten hentes først ved kald, aldrig ved import.
// Svarer true, når skrivningen er gået igennem; hver fejl giver false, så passet kan vise "Ikke gemt".
// Ordre 3183 (fund F17 i 3181): update uden .select() svarede "gemt", også når 0 rækker blev rørt (RLS, slettet pas).
// Nu hentes id på de rørte rækker, og et tomt svar tæller som fejl, ligesom saveDaily gør.
// Ordre 3372 (fund F18 i 3181): fejler skrivningen på nettet, lægges vurderingen i den kø, saveFeedback bruger
// (offlineSetQueue.js, én post pr. pas og atlet), og svaret er VURDERING_I_KOE. Køen sendes af saetSkrivning
// (sendVurderinger ved 'online', 'entropi:forbindelse', app-åbning og hver 20. sekund). Afviser serveren (4xx
// eller 0 rækker), lægges intet i køen, og svaret er false som før. Uden athleteId lægges intet i køen.
import { saveQueuedRating, loadQueuedRatings, clearQueuedRatingIfSame } from '../../offlineSetQueue.js'

export const VURDERING_I_KOE = 'koe'

export async function writeSessionRating({ sessionId, rating, comment, client, athleteId, storage } = {}) {
  if (typeof sessionId !== 'string' && typeof sessionId !== 'number') return false
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return false
  const note = typeof comment === 'string' && comment.trim() ? comment.trim() : null
  let result
  try {
    const database = client ?? (await import('../../supabase.js')).supabase
    result = await database.from('sessions').update({ athlete_rating: rating, athlete_comment: note }).eq('id', sessionId).select('id')
  } catch {
    return iKoe({ athleteId, sessionId, rating, note, storage })
  }
  if (result?.error) return serverAfviste(result) ? false : iKoe({ athleteId, sessionId, rating, note, storage })
  if (tomtSvar(result?.data)) return false
  // En ældre vurdering af samme pas i køen må ikke overskrive den nye senere.
  glemKoePost({ athleteId, sessionId, storage })
  return true
}

// Et tomt array efter update med select betyder, at ingen række blev rørt. null (klient uden select) tæller ikke som tomt.
export const tomtSvar = data => Array.isArray(data) && data.length === 0

// 4xx er serverens svar (RLS, ugyldig værdi, udløbet login) og prøves ikke igen. Netfejl (status 0 eller ingen) og 5xx gør.
export const serverAfviste = result => Number(result?.status) >= 400 && Number(result?.status) < 500

function iKoe({ athleteId, sessionId, rating, note, storage }) {
  if (!athleteId) return false
  return saveQueuedRating(athleteId, sessionId, { rating, comment: note }, storage ?? globalThis.localStorage) ? VURDERING_I_KOE : false
}

function glemKoePost({ athleteId, sessionId, storage }) {
  if (!athleteId) return
  const s = storage ?? globalThis.localStorage
  const post = loadQueuedRatings(athleteId, s)[sessionId]
  if (post) clearQueuedRatingIfSame(athleteId, sessionId, post, s)
}
