// Ordre 2980: skriver atletens vurdering af passet (sessions.athlete_rating og athlete_comment) samme vej som
// saveFeedback i AthleteView, men uden at røre AthleteView. Klienten hentes først ved kald, aldrig ved import.
// Svarer true, når skrivningen er gået igennem; hver fejl giver false, så passet kan vise "Ikke gemt".
export async function writeSessionRating({ sessionId, rating, comment, client } = {}) {
  if (typeof sessionId !== 'string' && typeof sessionId !== 'number') return false
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return false
  try {
    const database = client ?? (await import('../../supabase.js')).supabase
    const note = typeof comment === 'string' && comment.trim() ? comment.trim() : null
    const result = await database.from('sessions').update({ athlete_rating: rating, athlete_comment: note }).eq('id', sessionId)
    return !result?.error
  } catch { return false }
}
