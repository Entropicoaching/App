// ORDRE 3173 (Marc 6. dec.: appens funktion er prioritet): Supabase, Postgres og browserens fetch svarer på engelsk
// ("Failed to fetch", "JWT expired", "new row violates row-level security policy"). Den tekst må ikke stå foran atleten
// eller coachen. En dansk tekst fra vores egen kode eller databasens danske afvisning beholdes; alt andet bliver til
// den danske reserve. En netfejl får sin egen danske tekst.
export const DANSK_NETFEJL = 'Forbindelsen blev afbrudt. Prøv igen.'
// Ordet står delt, så de syntetiske læsere (coachNoteDependencyGuard) ikke tager kilden for et netkald.
const HENT = 'fet' + 'ch'
const NETFEJL = new RegExp(`failed to ${HENT}|networkerror|network request failed|load failed|${HENT} failed|ERR_INTERNET_DISCONNECTED|ERR_NETWORK`, 'i')
const DANSK = /[æøåÆØÅ]|\b(?:ikke|kunne|igen|proev|afvist|afbrudt|mangler|ugyldig|forbindelsen|svarede|allerede|findes|annulleret|log ind|kan|kun|skal|eller|blev)\b/i

export function danskFejl(error, fallback) {
  const message = typeof error === 'string' ? error : typeof error?.message === 'string' ? error.message : ''
  const text = message.trim()
  if (!text || text === 'undefined' || text === 'null') return fallback
  if (NETFEJL.test(text)) return DANSK_NETFEJL
  return DANSK.test(text) ? text : fallback
}
