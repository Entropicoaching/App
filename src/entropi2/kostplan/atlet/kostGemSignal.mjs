// 2411: Kost i dag melder, at en gem lige er lykkedes; Hjem venter da på sine læsninger i stedet for et øjeblik at mangle "Klaret: mad".
// Kun i hukommelsen og kun i ét minut; ingen læsning eller skrivning i databasen.
const VINDUE_MS = 60000
let sidste = null
export function markerKostGem(athleteId, day, nu = Date.now()) { sidste = { athleteId, day, nu } }
export function harNyKostGem(athleteId, day, nu = Date.now()) {
  return !!sidste && sidste.athleteId === athleteId && sidste.day === day && nu - sidste.nu < VINDUE_MS
}

// 3178 (Marc 6. dec.: "effektivisere hvordan atleten bruger appen"): Hjems "Frokost som planlagt" bestiller måltidet og åbner Kost;
// Kost i dag gemmer det med sin egen "spist som planlagt" (samme kvittering og Fortryd). Kun i hukommelsen, kun i 30 sekunder, kun én gang.
const BESTIL_MS = 30000
let bestilt = null
export function bestilPlanMaaltid(athleteId, day, navn, nu = Date.now()) { bestilt = { athleteId, day, navn: String(navn ?? '').trim(), nu } }
export function tagPlanBestilling(athleteId, day, nu = Date.now()) {
  const b = bestilt
  if (!b || b.athleteId !== athleteId || b.day !== day || nu - b.nu >= BESTIL_MS || !b.navn) return null
  bestilt = null
  return b.navn
}
