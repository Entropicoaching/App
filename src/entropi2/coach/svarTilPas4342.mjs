// Ordre 4342 (Marc 12. dec.: "coach- og feedbacksiden udvikles"): atletens svar på coachens feedback (4335) står i Indbakke
// som en almindelig ulæst besked. "Se ved passet" åbner atletens Log og lander ved passet med "Atletens svar".
// Ingen migration: målet er svarets tekst, som PasFeedback4328 kender fra sit eget forspand (dato og titel).
const START = 'Svar på feedback til passet '

// Rækken i Indbakke er et svar på feedback, når atletens nyeste ulæste besked er det.
export const erFeedbackSvar = row => row?.item?.kind === 'message' && typeof row?.athlete?.id === 'string'
  && typeof row.item.detail === 'string' && row.item.detail.trim().startsWith(START)

// Ét mål ad gangen (coachen åbner ét svar); det bruges én gang, så Log ikke ruller igen ved næste visning.
let maal = null
export function saetPasMaal(athleteId, content) {
  maal = typeof athleteId === 'string' && typeof content === 'string' && content.trim().startsWith(START)
    ? { athleteId, content: content.trim() } : null
  return maal !== null
}
// Passets forspand ("Svar på feedback til passet <dato> (<titel>): ") afgør, om målet er dette pas.
export function tagPasMaal(athleteId, forspand) {
  if (!maal || maal.athleteId !== athleteId || typeof forspand !== 'string' || !forspand || !maal.content.startsWith(forspand)) return false
  maal = null
  return true
}
