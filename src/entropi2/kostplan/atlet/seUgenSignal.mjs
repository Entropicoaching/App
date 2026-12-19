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

// 4418: Ugen ligger bag en knap på Kost; en frisk bestilling fra Hjem åbner den. Kigger kun (sletter ikke; Ugen tager den selv).
export function seUgenBestilt(nu = Date.now()) {
  let tid = bestilt
  try { const gemt = lager()?.getItem(NOEGLE); if (gemt != null) tid = Math.max(tid ?? 0, Number(gemt) || 0) } catch { /* som hukommelsen */ }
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

// 4241 (Marc 15. dec.: "når den samme ting opstår 2 gnge, så giver det forvirring"): Kost i dags næste måltid
// åbnes med ét tryk i Ugens måltid (Spist, Ret gram) i stedet for at stå som egen liste over Ugen. Kun i hukommelsen.
const aabnLyttere = new Set()
export function lytAabnIUgen(lyt) { aabnLyttere.add(lyt); return () => { aabnLyttere.delete(lyt) } }
// Giver true, når Ugen har åbnet måltidet (og ruller til det); uden Ugen sker intet.
export function aabnIUgen(mealId, doc = globalThis.document) {
  if (!aabnLyttere.size) return false
  aabnLyttere.forEach(lyt => lyt(mealId))
  rulTilUgen(doc)
  return true
}

// 4301 (Marc 15. dec.: "når den samme ting opstår 2 gnge"): næste måltid stod både i Kost i dag og i Ugens kort for i dag,
// begge over folden ved 390 px. Kost i dag melder, hvilket måltid dens Næste-knap viser; Ugen folder det kort til én linje.
let naesteId = null
const naesteLyttere = new Set()
export function saetNaesteIUgen(id) {
  const nyt = id ?? null
  if (nyt === naesteId) return
  naesteId = nyt
  naesteLyttere.forEach(lyt => lyt())
}
export function lytNaesteIUgen(lyt) { naesteLyttere.add(lyt); return () => { naesteLyttere.delete(lyt) } }
export const naesteIUgen = () => naesteId

// 4362 (Marc 15. dec.: "når den samme ting opstår 2 gnge"): står dagens måltid åbent i Ugen (ret, tal, Spist), gentager Kost i dag
// det ikke i sin Næste-knap. Ugen melder det åbne måltid i samme tryk, som åbner det, så siden ikke hopper efter rulningen. Kun i hukommelsen.
let aabentId = null
const aabentLyttere = new Set()
export function saetAabentIUgen(id) {
  const nyt = id ?? null
  if (nyt === aabentId) return
  aabentId = nyt
  aabentLyttere.forEach(lyt => lyt())
}
export function lytAabentIUgen(lyt) { aabentLyttere.add(lyt); return () => { aabentLyttere.delete(lyt) } }
export const aabentIUgen = () => aabentId
