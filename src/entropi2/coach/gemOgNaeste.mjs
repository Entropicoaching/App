import { saveNextItems, nextInboxReply } from '../../dashboard/coachSaveNext.mjs'

// Ordre 3933: Gem og næste i Entropi 2-tråden. Forsiden og indbakken melder køen og "åbn række" hertil;
// tråden spørger, om den åbnede række var en besked, og går bagefter videre til næste atlet, der kræver coachen.
// Intet gemmes her: svaret sendes af trådens egen controller. Dashboard.jsx er uændret.
const run = { items: [], coachId: null, openItem: null, open: null, completed: new Set() }

export function registrerKoe({ items, coachId, openItem }) {
  run.items = Array.isArray(items) ? items : []
  run.coachId = coachId ?? null
  run.openItem = typeof openItem === 'function' ? openItem : null
}

// Et nyt tryk på en række starter en ny gennemgang; Gem og næste selv bevarer de besvarede.
export function noterAabnet(item, behold = false) {
  if (!behold) run.completed = new Set()
  run.open = item?.athlete?.id && (item.kind === 'message' || item.kind === 'video')
    ? { key: item.key, kind: item.kind, athleteId: item.athlete.id } : null
}


const klar = (athleteId, kind) => Boolean(run.open && run.open.kind === kind && run.open.athleteId === athleteId && run.openItem)

export function gemOgNaesteKlar(athleteId) { return klar(athleteId, 'message') }

// Ordre 3974: en videorække åbnet fra tråden får samme næste-vej; tråden viser stadig kun knappen for beskeder.
export function gemOgNaesteVideoKlar(athleteId) { return klar(athleteId, 'video') }

// Ordre 3991: er der en videorække at gå videre til? Samme kø og udelukkelser som efterSvar; ændrer intet.
export function harNaesteVideo(athleteId) {
  if (!klar(athleteId, 'video')) return false
  const completed = new Set(run.completed).add(run.open.key)
  for (const item of run.items) if (item?.athlete?.id === athleteId && item.key) completed.add(item.key)
  const koe = saveNextItems(run.items, run.coachId, 'message').filter(item => item?.athlete?.id !== athleteId)
  return Boolean(nextInboxReply(koe, run.open.key, completed))
}

// Kaldes, når svaret er bekræftet gemt (video: efterVideoSvar). Åbner næste række og returnerer 'aabnet', eller 'ingen' når køen er tom.
export const efterSvar = (athleteId, kind = 'message') => {
  if (!klar(athleteId, kind)) return null
  run.completed.add(run.open.key)
  for (const item of run.items) if (item?.athlete?.id === athleteId && item.key) run.completed.add(item.key)
  const koe = saveNextItems(run.items, run.coachId, 'message').filter(item => item?.athlete?.id !== athleteId)
  const next = nextInboxReply(koe, run.open.key, run.completed)
  if (!next) { run.open = null; return 'ingen' }
  noterAabnet(next, true)
  run.openItem(next, 'inbox')
  return 'aabnet'
}

export const efterVideoSvar = athleteId => efterSvar(athleteId, 'video')

export function nulstilGemOgNaeste() {
  run.items = []; run.coachId = null; run.openItem = null; run.open = null; run.completed = new Set()
}
