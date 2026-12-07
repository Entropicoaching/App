// Ordre 3051: coachen aktiverer første kostplan, mens klienten har appen åben. Kost-fanen og "Log mad"
// skal komme uden genindlæsning. Atletens app læser kostPakke igen, når appen kommer i forgrunden og når
// atleten skifter til Hjem, højst én læsning pr. 60 s pr. atlet (login-læsningen tæller med).
// Kun false til true bruges: Kost forsvinder aldrig under fingrene, og en fejlet læsning beholder værdien.
export const KOST_PAKKE_LIVE_MS = 60000

const sidst = new Map()

export function noterKostPakkeLaest(athleteId, at = Date.now()) {
  if (typeof athleteId === 'string' && athleteId) sidst.set(athleteId, at)
}

export function nulstilKostPakkeLive() { sidst.clear() }

// Samme læsning som ved login (laesninger.js, kostplan_v1_plans); klienten hentes først ved kald, aldrig ved import.
export async function laesKostPakkeLive({ athleteId, client }) {
  const { laesKostPakke } = await import('./laesninger.js')
  const database = client ?? (await import('../supabase.js')).supabase
  return laesKostPakke(database, athleteId)
}

// Appen kommer i forgrunden: fanen bliver synlig igen eller vinduet får fokus. Giver en afmelding.
export function lytTilForgrund(fn, { win = globalThis, doc = globalThis.document } = {}) {
  const synlig = () => { if (doc?.visibilityState !== 'hidden') fn() }
  doc?.addEventListener?.('visibilitychange', synlig)
  win?.addEventListener?.('focus', fn)
  return () => {
    doc?.removeEventListener?.('visibilitychange', synlig)
    win?.removeEventListener?.('focus', fn)
  }
}

// Sætter feltet på den viste række (samme identitet som ved login, så trænings-lease'en består) og
// kalder onAktiveret, så værten tegner igen. Giver true, når Kost netop er blevet synlig.
export async function opdaterKostPakke(athlete, { read = laesKostPakkeLive, client, now = Date.now, onAktiveret } = {}) {
  if (athlete == null || typeof athlete !== 'object' || athlete.kostPakke !== false) return false
  const athleteId = athlete.id
  if (typeof athleteId !== 'string' || !athleteId) return false
  const at = now()
  const forrige = sidst.get(athleteId)
  if (forrige != null && at - forrige < KOST_PAKKE_LIVE_MS) return false
  sidst.set(athleteId, at)
  let value
  try { value = await read({ athleteId, client }) } catch { return false }
  if (value !== true || athlete.kostPakke !== false) return false
  athlete.kostPakke = true
  if (typeof onAktiveret === 'function') onAktiveret()
  return true
}
