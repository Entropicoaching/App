// Ordre 3331 (Marc 7. dec.: atleter er stadig forvirrede over appen): Enkel visning viser coachens seneste besked og seneste videosvar
// som tekst, også når de er læst. Kun læsning af beskeder og videosvar, som Hjem allerede har; ingen ny hentning eller skrivning.
import { messageText } from '../conversation/conversationModel.mjs'
import { senesteVideoSvar } from '../home/ulaestBesked.mjs'

const GRAENSE = 90
const kort = tekst => {
  const t = Array.from(tekst.replace(/\s+/g, ' ').trim())
  return t.length <= GRAENSE ? t.join('') : `${t.slice(0, GRAENSE).join('').replace(/\s+\S*$/, '')}…`
}

// { besked, video }: forkortet tekst eller null. Kun egne beskeder (athlete_id), hvis feltet findes.
export function senesteBeskedLinjer(messages, athleteId) {
  const tekst = m => typeof m?.content === 'string' ? messageText(m, { hideStandaloneVideoId: true })?.trim() : ''
  const coach = (Array.isArray(messages) ? [...messages] : []).reverse().find(m => m?.sender_role === 'coach'
    && (m.athlete_id == null || m.athlete_id === athleteId) && tekst(m))
  const video = athleteId ? senesteVideoSvar(athleteId) : null
  return { besked: coach ? kort(tekst(coach)) : null, video: video?.text ? kort(video.text) : null }
}
