// Ordre 2980: skriver atletens vurdering af passet (sessions.athlete_rating og athlete_comment) samme vej som
// saveFeedback i AthleteView, men uden at røre AthleteView. Klienten hentes først ved kald, aldrig ved import.
// Svarer true, når skrivningen er gået igennem; hver fejl giver false, så passet kan vise "Ikke gemt".
// Ordre 3183 (fund F17 i 3181): update uden .select() svarede "gemt", også når 0 rækker blev rørt (RLS, slettet pas).
// Nu hentes id på de rørte rækker, og et tomt svar tæller som fejl, ligesom saveDaily gør.
export async function writeSessionRating({ sessionId, rating, comment, client } = {}) {
  if (typeof sessionId !== 'string' && typeof sessionId !== 'number') return false
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return false
  try {
    const database = client ?? (await import('../../supabase.js')).supabase
    const note = typeof comment === 'string' && comment.trim() ? comment.trim() : null
    const result = await database.from('sessions').update({ athlete_rating: rating, athlete_comment: note }).eq('id', sessionId).select('id')
    if (result?.error) return false
    return !tomtSvar(result?.data)
  } catch { return false }
}

// Et tomt array efter update med select betyder, at ingen række blev rørt. null (klient uden select) tæller ikke som tomt.
export const tomtSvar = data => Array.isArray(data) && data.length === 0
