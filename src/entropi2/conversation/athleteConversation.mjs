import { messageText } from './conversationModel.mjs'
import { videoKvitteringTekst, videoKvitteret } from '../../athlete/videoFeedbackFollowUp.mjs'
// Suggestions are deliberately small; the athlete chooses what is true.
export function athleteQuestion(thread = []) {
  const messages = thread.filter(item => item.kind === 'message')
  const last = messages.at(-1)
  return last?.value.sender_role === 'coach' && last.value.content.includes('?') ? last : null
}

export function athleteAnswers(question) {
  if (!question) return []
  const text = messageText(question.value).trim()
  if (/^(har|er|kan|vil|skal|må|fik|gik|var|havde|kunne|føles)(?=\s|[?.,!]|$)/iu.test(text))
    return ['Ja', 'Nej', 'Jeg er i tvivl']
  return ['Jeg har brug for hjælp', 'Jeg vender tilbage']
}

export function athleteAnswerContent(question, answer) {
  if (!athleteAnswers(question).includes(answer)) throw Error('Vælg et af de viste svar.')
  const text = messageText(question.value).trim()
  const chars = Array.from(text)
  return `Svar på: ${chars.slice(0, 240).join('')}${chars.length > 240 ? '…' : ''}\n${answer}`
}

export function athleteSetContent(set, note) {
  if (typeof set !== 'string' || !set.trim() || set.trim().length > 160
    || typeof note !== 'string' || !note.trim() || note.trim().length > 240)
    throw Error('Beskriv sættet på højst 160 tegn og skriv en note på højst 240 tegn.')
  return `Fra passet · ${set.trim()}\n${note.trim()}`
}

// Ordre 2769: atleten kvitterer for coachens delte videosvar med ét tryk (samme tekst som Beskeder).
export function athleteVideoReceipt(thread = [], key) {
  const item = thread.find(row => row.key === key)
  return item?.kind === 'video' && item.value.status === 'shared' ? item : null
}
export function athleteVideoAcknowledged(thread = [], analysisId) {
  return videoKvitteret(thread.filter(item => item.kind === 'message').map(item => item.value), analysisId)
}
export function athleteVideoReceiptContent(thread, key) {
  const item = athleteVideoReceipt(thread, key)
  if (!item) throw Error('Videosvaret findes ikke længere. Opdatér samtalen.')
  if (athleteVideoAcknowledged(thread, item.value.id)) throw Error('Du har allerede kvitteret for dette videosvar.')
  return videoKvitteringTekst(item.value)
}
