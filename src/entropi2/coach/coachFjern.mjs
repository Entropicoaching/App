// Ordre 3914 (Marc 12. dec.: "lige nu kan jeg fx ikke FJERNE notifikationer"): coachen fjerner en notifikation
// med ét tryk eller alle med "Fjern alle". Beskeder markeres læst i messages.read_by_coach (samme skrivning som
// samtalen), check-in i coach_signal_actions (checkinSet). Resten (videoer, smerte, log, program) har intet
// set-felt for coachen; de gemmes lokalt pr. coach med et aftryk. Kommer der noget nyt af samme slags, skifter
// aftrykket (nyt tidspunkt, antal eller grund), og rækken vises igen.
const PREFIX = 'entropi2:coach-fjernet:'
const MAKS = 500
const lager = storage => storage ?? (typeof window !== 'undefined' ? window.localStorage : null)

export const fjernAftryk = row => [row?.item?.createdAt ?? '', row?.item?.count ?? '', row?.reason ?? ''].join('|')

// Ordre 3994: en række i Kræver dig i dag samler flere grunde (grunde) med hver sin nøgle (besked pr. atlet og spor,
// video pr. id). Alle grundenes nøgler fjernes og huskes; rækken er fjernet, når hver grund er det. En ny grund vises igen.
export const grundeAf = row => row?.grunde?.length ? row.grunde : [row]
export const erFjernet = (fjernet, row) => grundeAf(row).every(g => g?.key && fjernet?.[g.key] === fjernAftryk(g))
// En række i indbakken kan samle flere opgaver for samme atlet (andre); alle fjernes sammen.
export const medAndre = rows => rows.flatMap(row => [row, ...(row?.andre ?? [])])
export function udenFjernede(rows, fjernet) {
  return Array.isArray(rows) ? rows.filter(row => !erFjernet(fjernet, row)) : []
}
// Ordre 4284: en række, der står tilbage, mister de grunde, coachen har fjernet (fx en besked fjernet i Indbakken), så
// "Også: 1 ulæst besked" ikke står på Forsiden, når Indbakkens tal er 0. Den første tilbageværende grund bliver rækkens grund.
export function udenFjernedeGrunde(row, fjernet) {
  const grunde = row?.grunde
  if (!Array.isArray(grunde) || grunde.length < 2) return row
  const rest = grunde.filter(g => !(g?.key && fjernet?.[g.key] === fjernAftryk(g)))
  return rest.length && rest.length < grunde.length ? { ...row, ...rest[0], reasons: rest.map(g => g.reason), grunde: rest } : row
}
export function medFjernet(fjernet, rows) {
  const next = { ...(fjernet ?? {}) }
  for (const g of medAndre(rows).flatMap(grundeAf)) if (g?.key) { delete next[g.key]; next[g.key] = fjernAftryk(g) }
  const keys = Object.keys(next)
  for (const key of keys.slice(0, -MAKS)) delete next[key]
  return next
}

export function indlaesFjernet(coachId, storage) {
  if (typeof coachId !== 'string' || !coachId) return {}
  try {
    const raw = lager(storage)?.getItem(PREFIX + coachId)
    const data = raw ? JSON.parse(raw) : {}
    return data && typeof data === 'object' && !Array.isArray(data) ? data : {}
  } catch { return {} }
}
export function gemFjernet(coachId, fjernet, storage) {
  if (typeof coachId !== 'string' || !coachId) return false
  try { lager(storage)?.setItem(PREFIX + coachId, JSON.stringify(fjernet ?? {})); return true } catch { return false }
}

// Atletens ulæste beskeder i sporet markeres læst af coachen. Kun den valgte atlets rækker; RLS afgør resten.
export async function markerBeskederLaest(client, athleteId, track) {
  if (!client || typeof client.from !== 'function' || typeof athleteId !== 'string' || !athleteId) return false
  try {
    let query = client.from('messages').update({ read_by_coach: true })
      .eq('athlete_id', athleteId).eq('sender_role', 'athlete').eq('read_by_coach', false)
    if (track === 'teknik') query = query.eq('category', 'teknik')
    else if (track === 'besked') query = query.or('category.eq.besked,category.is.null')
    const { error } = await query
    return !error
  } catch { return false }
}
export const beskedRaekker = rows => medAndre(rows).filter(row => row?.item?.kind === 'message' && row.athlete?.id)
