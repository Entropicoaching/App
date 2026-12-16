// Ordre 4197: tekster og visning for "Generér næste uge". Ren logik, så den kan prøves i node.
// Fejl fra draft-next-week bliver til én dansk sætning, der siger hvad coachen kan gøre;
// tekniske detaljer vises ikke.

export const UDKAST_FEJL = 'Udkastet kunne ikke dannes. Prøv igen.'
export const INGEN_UGE = 'Atleten har ingen uge at bygge på endnu. Opret uge 1 med "+ Ny uge", og generér så næste uge.'
export const INGEN_PAS = 'Den seneste uge har ingen pas med øvelser. Tilføj pas og øvelser i ugen, og generér igen.'
export const ugeFindesTekst = n => `Uge ${n} findes allerede med indhold. Ret den uge direkte, eller slet den før du genererer igen.`

/** Fejltekst ud fra svarets status og serverens tekst (både den rigtige edge-funktion og mocken). */
export function udkastFejltekst(status, serverTekst) {
  const tekst = typeof serverTekst === 'string' ? serverTekst.trim() : ''
  if (tekst === INGEN_UGE || tekst === INGEN_PAS) return tekst
  const findes = tekst.match(/^Uge (\d+) findes allerede med indhold/)
  if (findes) return ugeFindesTekst(findes[1])
  if (status === 404 && /ingen uge/i.test(tekst)) return INGEN_UGE
  return UDKAST_FEJL
}

/** Læser status og serverens fejltekst fra supabase-js' functions.invoke-svar. */
export async function laesUdkastFejl({ data, error }) {
  if (typeof data?.error === 'string') return udkastFejltekst(200, data.error)
  const svar = error?.context
  let tekst = null
  try { if (typeof svar?.json === 'function') tekst = (await svar.json())?.error } catch { /* ingen tekst */ }
  return udkastFejltekst(svar?.status, tekst)
}

// Ordre 4272: draft-next-week skriver "UDKAST uge N - genereret ..., SKAL reviewes af ..." som coachnote.
// Den note er til coachen; sendes den med, ser atleten den på sin uge, og coachen ser ugen som udkast.
const AUTO_NOTE = /^UDKAST uge \d+ - genereret .*SKAL reviewes af /

/** Udkastet som det sendes til atleten: uden den automatiske udkastnote. Rører ikke progressionen. */
export function udkastTilAfsendelse(draft) {
  const p = draft?.p_payload
  if (!p || !AUTO_NOTE.test(String(p.coachNote || ''))) return draft
  const { coachNote: _note, ...uden } = p
  return { ...draft, p_payload: uden }
}

const DAGE = { monday: 'Mandag', tuesday: 'Tirsdag', wednesday: 'Onsdag', thursday: 'Torsdag', friday: 'Fredag', saturday: 'Lørdag', sunday: 'Søndag' }
const tal = v => String(v).replace('.', ',')

/** Udkastets pas som læsbare linjer: dag, pas og øvelser med sæt, reps og kg. */
export function udkastDage(payload) {
  return (payload?.sessions || []).map((pas, i) => ({
    key: `${i}-${pas.label || ''}`,
    dag: DAGE[String(pas.day || '').toLowerCase()] || 'Dag ikke sat',
    pas: pas.label || `Pas ${i + 1}`,
    oevelser: (pas.exercises || []).map(e => {
      const saet = Array.isArray(e.sets) ? e.sets : []
      const forste = saet[0] || {}
      const reps = forste.reps ?? e.reps
      const dele = [`${saet.length || 1} × ${reps ?? '?'}`]
      if (typeof forste.weight === 'number') dele.push(`${tal(forste.weight)} kg`)
      if (typeof e.rpeTarget === 'number') dele.push(`RPE ${tal(e.rpeTarget)}`)
      return `${e.name}: ${dele.join(' · ')}`
    }),
  }))
}
