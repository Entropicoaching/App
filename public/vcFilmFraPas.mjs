// Ordre 4154: "Film sættet" fra passet hele vejen. Passet skriver sættet i FILM_SAET_KEY
// (src/entropi2/session/filmSendt4154.mjs, samme nøgler). Videosiden vælger øvelsen ud fra det, viser
// "Send til coach" straks efter valg af video (stangbanen er frivillig), og skriver FILM_SENDT_KEY,
// når klippet er sendt, så passet kan vise det ved sættet. Ingen globale afhængigheder ved import.
export const FILM_SAET_KEY = 'entropi_film_saet'
export const FILM_SENDT_KEY = 'entropi_film_sendt'
const FRISK_MS = 15 * 60 * 1000
const HOLD_MS = 18 * 60 * 60 * 1000
const MAKS_SENDT = 40
export const DIREKTE_TILSTANDE = ['ready', 'target', 'confirm', 'error']
export const FORKERT_FIL_TEKST = 'Det er ikke en video. Vælg en videofil (fx .mp4 eller .mov) fra kamerarullen.'

const laes = (storage, key) => {
  try { return JSON.parse(storage?.getItem(key) || 'null') } catch { return null }
}

export function laesFilmSaet(storage, nu = Date.now()) {
  const k = laes(storage, FILM_SAET_KEY)
  if (!k || !k.exerciseId || !(nu - Number(k.at) < FRISK_MS) || Number(k.at) > nu) return null
  return k
}

// Øvelsens navn til videosidens løft (liftSel). Ukendt øvelse: null, atleten vælger selv.
export function liftFraOevelse(navn) {
  const n = String(navn || '').toLowerCase()
  if (/sumo/.test(n) && /dødløft|deadlift/.test(n)) return 'Sumo dødløft'
  if (/dødløft|deadlift/.test(n)) return 'Dødløft'
  if (/bænk|bench/.test(n)) return 'Bænkpres'
  if (/squat|knæbøj/.test(n)) return 'Squat'
  return null
}

export function erForkertFil(file) {
  return !!(file && file.type && !/^video\//i.test(file.type))
}

// Klippet er sendt: sættet skrives i listen, og konteksten fjernes, så næste video ikke hæftes på samme sæt.
export function markerSendt(storage, nu = Date.now()) {
  const k = laesFilmSaet(storage, nu)
  if (!k) return false
  const gamle = laes(storage, FILM_SENDT_KEY)
  const liste = (Array.isArray(gamle) ? gamle : []).filter(r => r && nu - Number(r.at) < HOLD_MS)
  liste.push({ athleteId: k.athleteId ?? null, sessionId: k.sessionId ?? null, exerciseId: k.exerciseId, setNumber: k.setNumber, at: nu })
  try {
    storage.setItem(FILM_SENDT_KEY, JSON.stringify(liste.slice(-MAKS_SENDT)))
    storage.removeItem(FILM_SAET_KEY)
    return true
  } catch { return false }
}

// Forvælger løftet fra passet, hvis atleten ikke selv har valgt et.
export function forvaelgLoeft(doc, storage, nu = Date.now()) {
  const label = liftFraOevelse(laesFilmSaet(storage, nu)?.exerciseName)
  const sel = doc.getElementById('liftSel')
  if (!label || !sel || sel.value) return null
  if (![...sel.options].some(o => o.value === label || o.textContent === label)) return null
  sel.value = label
  const vist = doc.getElementById('vcAthleteLift')
  if (vist) vist.value = label
  sel.dispatchEvent(new doc.defaultView.Event('change', { bubbles: true }))
  return label
}

// "Send til coach" i bunden, så snart videoen er valgt. Stangbanen er et frivilligt ekstra.
export function mountDirekteSend(doc, { footer, upload, bridgeReady, alert, state }) {
  if (!footer) return null
  const knap = doc.createElement('button')
  knap.type = 'button'
  knap.id = 'vcDirekteSendBtn'
  knap.textContent = 'Send til coach'
  knap.setAttribute('aria-label', 'Send videoen til din coach uden stangbane')
  knap.hidden = true
  footer.appendChild(knap)
  let sender = false
  const sync = () => {
    const vis = DIREKTE_TILSTANDE.includes(state())
    knap.hidden = !vis
    knap.disabled = sender
    doc.body.dataset.direkteSend = String(vis)
  }
  knap.onclick = async () => {
    if (sender) return
    if (!bridgeReady()) {
      alert('Forbindelsen til appen er ikke klar. Luk VideoCoach og åbn den fra appen igen.')
      return
    }
    sender = true; sync()
    try { await upload() } finally { sender = false; sync() }
  }
  const Observer = doc.defaultView?.MutationObserver
  if (typeof Observer === 'function') new Observer(sync).observe(doc.body, { attributes: true, attributeFilter: ['data-athlete-state'] })
  sync()
  return { knap, sync }
}
