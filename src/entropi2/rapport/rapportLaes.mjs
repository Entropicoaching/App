// Ordre 4408: atletens læsning af sendte fremgangsrapporter og Hjem-linjens tilstand. Holdes let (ingen beregning),
// fordi Hjem ligger i atletens start; selve rapportvisningen hentes først ved tryk.
export const RAPPORT_TABEL = 'fremgangsrapport_v1'
export const KOLONNER = 'id, athlete_id, periode_fra, periode_til, label, data, kommentar, sendt_at'

// Atletens sendte rapporter, nyeste først. Databasen viser kun sendte; filteret her er en ekstra sikring.
// Uden klient bruges appens egen (atletens login), som AtletUgevideo på Hjem.
export async function laesSendteRapporter({ client, athleteId } = {}) {
  if (typeof athleteId !== 'string' || !athleteId) return null
  try {
    const database = client ?? (await import('../../supabase.js')).supabase
    const { data, error } = await database.from(RAPPORT_TABEL).select(KOLONNER).eq('athlete_id', athleteId)
      .not('sendt_at', 'is', null).order('sendt_at', { ascending: false }).limit(12)
    if (error || !Array.isArray(data)) return null
    return data.filter(r => r?.sendt_at && r.data && typeof r.data === 'object')
  } catch { return null }
}

// Hjem-linjen: seneste sendte rapport, som atleten ikke har åbnet på denne enhed.
const SET_NOEGLE = 'entropi-fremgangsrapport-set-4408'
export function rapportSet(id, storage = globalThis.localStorage) {
  try { return !!id && (storage?.getItem(SET_NOEGLE) || '').split(',').includes(id) } catch { return false }
}
export function markerRapportSet(id, storage = globalThis.localStorage) {
  try {
    const set = (storage?.getItem(SET_NOEGLE) || '').split(',').filter(Boolean)
    if (id && !set.includes(id)) storage?.setItem(SET_NOEGLE, [...set, id].slice(-24).join(','))
  } catch { /* privat tilstand: linjen bliver bare stående */ }
}
export function hjemLinjeTekst(row) {
  const maaned = String(row?.label || '').split(' ')[0]
  return maaned ? `Din rapport for ${maaned} er klar` : 'Din rapport er klar'
}
