// Ordre 4342 (Marc 12. dec.: "coach- og feedbacksiden udvikles"): atletens svar på coachens feedback (4335) står i Indbakke
// som en almindelig ulæst besked. "Se ved passet" åbner atletens Log og lander ved passet med "Atletens svar".
// Ingen migration: målet er svarets tekst, som PasFeedback4328 kender fra sit eget forspand (dato og titel).
import { feedbackSvarForspand } from '../home/feedbackSvar4335.mjs'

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
// Ordre 4347: Log afgør målet ud fra de hentede pas. Findes passet ikke (fx ældre end de hentede logs), siger Log det,
// og målet glemmes, så det aldrig står til næste klik.
export function pasMaalILog(athleteId, sessions) {
  if (!maal || maal.athleteId !== athleteId) return null
  const pas = (Array.isArray(sessions) ? sessions : []).find(s => {
    const forspand = feedbackSvarForspand(s?.date, s?.sessionTitle)
    return forspand && maal.content.startsWith(forspand)
  })
  return pas ? { pas } : { mangler: true }
}
export function glemPasMaal() { maal = null }
// Passets forspand ("Svar på feedback til passet <dato> (<titel>): ") afgør, om målet er dette pas.
export function tagPasMaal(athleteId, forspand) {
  if (!maal || maal.athleteId !== athleteId || typeof forspand !== 'string' || !forspand || !maal.content.startsWith(forspand)) return false
  maal = null
  return true
}

// Ordre 4355 (Marc 15. dec.: "det irritere mig når jeg kan se tallet i appen"): "Se ved passet" er at læse svaret.
// Svaret markeres læst af coachen i sit spor (som når samtalen åbnes), så tallet falder med 1 og står sådan efter genindlæsning.
// onLaest(row) får kaldet med det samme (rækken skjules lokalt); markerLaest skriver read_by_coach. Log åbnes ved passet som før.
export function seVedPasset({ row, openProfile, onLaest, markerLaest } = {}) {
  if (!erFeedbackSvar(row)) return Promise.resolve(false)
  saetPasMaal(row.athlete.id, row.item.detail)
  if (typeof onLaest === 'function') onLaest(row)
  if (typeof openProfile === 'function') openProfile(row.athlete, 'log', 'inbox')
  return typeof markerLaest === 'function'
    ? Promise.resolve().then(() => markerLaest(row.athlete.id, row.item.track)).then(() => true, () => false)
    : Promise.resolve(false)
}
