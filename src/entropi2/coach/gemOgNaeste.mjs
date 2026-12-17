import { saveNextItems, nextInboxReply } from '../../dashboard/coachSaveNext.mjs'

// Ordre 3933: Gem og næste i Entropi 2-tråden. Forsiden og indbakken melder køen og "åbn række" hertil;
// tråden spørger, om den åbnede række var en besked, og går bagefter videre til næste atlet, der kræver coachen.
// Intet gemmes her: svaret sendes af trådens egen controller. Dashboard.jsx er uændret.
const run = { items: [], coachId: null, openItem: null, open: null, completed: new Set() }

export function registrerKoe({ items, coachId, openItem }) {
  const next = Array.isArray(items) ? items : []
  // Ordre 4151: forsiden gengives en sidste gang med tom kø, når coachen åbner en række (visningen skifter til atleten),
  // og tømte køen midt i gennemgangen, så Gem og næste altid meldte "ingen". Mens en række er åben, beholdes den kø, der var.
  if (!next.length && run.open && run.items.length) {
    if (typeof openItem === 'function') run.openItem = openItem
    return
  }
  run.items = next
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

// Ordre 4151 (H rettelse 1): en video åbnet fra tråden får næste-vejen, uanset om rækken fra Kræver dig var en besked eller en video.
// Coachen åbner atletens beskedrække, trykker Se video og svarer på klippet; næste atlet skal åbnes som efter et beskedsvar.
const aaben = athleteId => Boolean(run.open && run.open.athleteId === athleteId && run.openItem)

// Ordre 3974: en videorække åbnet fra tråden får samme næste-vej; tråden viser stadig kun knappen for beskeder.
export function gemOgNaesteVideoKlar(athleteId) { return aaben(athleteId) }

// Hvilken art række coachen åbnede for atleten ('message' eller 'video'), ellers null. Modalen bruger den til at vælge vej.
export function aabenRaekkeArt(athleteId) { return aaben(athleteId) ? run.open.kind : null }

// Ordre 3991: er der en videorække at gå videre til? Samme kø og udelukkelser som efterSvar; ændrer intet.
export function harNaesteVideo(athleteId) {
  if (!aaben(athleteId)) return false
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

// Ordre 4151: efter et videosvar gås videre fra den åbnede række, også når den var en besked.
export const efterVideoSvar = athleteId => aaben(athleteId) ? efterSvar(athleteId, run.open.kind) : null

// Ordre 4392: efter Send på en video står coachen igen, hvor coachen kom fra (Indbakke eller forsiden med Dine atleter).
// Forsiden og indbakken melder stedet, når en videorække åbnes; modalen spørger efter et bekræftet svar.
let retur = null
export function noterVideoRetur(item, returnView, callbacks) {
  retur = item?.kind === 'video' && item.athlete?.id && typeof callbacks?.setView === 'function'
    ? { athleteId: item.athlete.id, view: returnView === 'inbox' ? 'inbox' : 'list', setView: callbacks.setView,
      setSelectedAthlete: typeof callbacks.setSelectedAthlete === 'function' ? callbacks.setSelectedAthlete : null }
    : null
}
export function tilbageEfterVideoSvar(athleteId) {
  if (!retur || retur.athleteId !== athleteId) return null
  const { view, setView, setSelectedAthlete } = retur
  retur = null
  if (run.open?.athleteId === athleteId) run.open = null
  setSelectedAthlete?.(null)
  setView(view)
  return view
}

export function nulstilGemOgNaeste() {
  run.items = []; run.coachId = null; run.openItem = null; run.open = null; run.completed = new Set(); retur = null
}
