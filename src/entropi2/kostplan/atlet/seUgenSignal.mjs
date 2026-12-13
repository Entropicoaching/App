// 4152 (Marc 13. dec.: "det skal være nemmere at tjekke for brugeren og mere synliggjort"): Hjems "Se ugens måltider"
// bestiller, at Kost ruller frem til Ugen (4101), når den er tegnet. Kun i hukommelsen og sessionStorage, kun i 30 sekunder,
// kun én gang. Ingen læsning eller skrivning i databasen.
const NOEGLE = 'entropi-se-kostugen-4152'
const VINDUE_MS = 30000
let bestilt = null

const lager = () => { try { return globalThis.sessionStorage ?? null } catch { return null } }

export function bestilSeUgen(nu = Date.now()) {
  bestilt = nu
  try { lager()?.setItem(NOEGLE, String(nu)) } catch { /* uden lager gælder hukommelsen */ }
}

// Giver true én gang, hvis bestillingen er under 30 sekunder gammel; sletter den altid.
export function tagSeUgen(nu = Date.now()) {
  let tid = bestilt
  try { const gemt = lager()?.getItem(NOEGLE); if (gemt != null) { tid = Math.max(tid ?? 0, Number(gemt) || 0); lager()?.removeItem(NOEGLE) } } catch { /* som hukommelsen */ }
  bestilt = null
  return tid != null && tid > 0 && nu - tid >= 0 && nu - tid < VINDUE_MS
}

// Ruller Ugen frem, hvis den findes; bruges af Hjem-signalet og Kost i dags egen knap.
export function rulTilUgen(doc = globalThis.document) {
  const el = doc?.querySelector?.('[data-uge-overblik]')
  if (!el || typeof el.scrollIntoView !== 'function') return false
  el.scrollIntoView({ block: 'start', behavior: 'smooth' })
  return true
}

// Ugen tegnes, mens Kost i dag over den stadig hentes og vokser, og Kost kan gentegne Ugen undervejs. Rulningen gentages derfor
// uafhængigt af komponenten et par gange de første sekunder; findes Ugen ikke i det øjeblik, sker intet.
export const RUL_IGEN_MS = [0, 400, 1000, 1800, 3000]
let rulTimere = []
export function rulTilUgenSnart(rul = () => rulTilUgen()) {
  rulTimere.forEach(clearTimeout)
  rulTimere = RUL_IGEN_MS.map(ms => { const t = setTimeout(() => { try { rul() } catch { /* ingen rulning er ikke en fejl */ } }, ms); t.unref?.(); return t })
}
