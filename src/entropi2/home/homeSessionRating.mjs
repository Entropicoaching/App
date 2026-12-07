// Ordre 2980: skriver atletens vurdering af passet (sessions.athlete_rating og athlete_comment) samme vej som
// saveFeedback i AthleteView, men uden at røre AthleteView. Klienten hentes først ved kald, aldrig ved import.
// Svarer true, når skrivningen er gået igennem; hver fejl giver false, så passet kan vise "Ikke gemt".
// Ordre 3207: 0 opdaterede rækker (RLS, slettet pas) er også en fejl, ellers melder passet "gemt" uden at noget er gemt.
export async function writeSessionRating({ sessionId, rating, comment, client } = {}) {
  if (typeof sessionId !== 'string' && typeof sessionId !== 'number') return false
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return false
  try {
    const database = client ?? (await import('../../supabase.js')).supabase
    const note = typeof comment === 'string' && comment.trim() ? comment.trim() : null
    const result = await database.from('sessions').update({ athlete_rating: rating, athlete_comment: note }).eq('id', sessionId).select('id')
    return !result?.error && Array.isArray(result?.data) && result.data.length > 0
  } catch { return false }
}
