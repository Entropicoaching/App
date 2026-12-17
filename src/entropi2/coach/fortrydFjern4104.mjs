// Ordre 4104 (Marc 12. dec.: "først skal coachen kunne fjerne notifikationer"): efter Fjern og Fjern alle står
// "Fjernet. Fortryd" i 8 sekunder. Fortryd giver præcis det fjernede tilbage: den lokale husk for de berørte nøgler,
// de beskeder Fjern markerede læst (ved id), og check-in-markøren (sat lige før check-in'ens afsendelse, så netop
// den vises igen). Ingen ny tabel eller kolonne: messages.read_by_coach og coach_signal_actions findes i dag.
import { gemFjernet, grundeAf, medAndre, markerBeskederLaest } from './coachFjern.mjs'
import { CHECKIN_DETECTOR } from './checkinSignal.mjs'
import { gemVideoKryds } from './videoKryds4359.mjs'

export const FORTRYD_MS = 8000
export const fortrydAaben = (batch, nu = Date.now()) => Boolean(batch) && nu - batch.start < FORTRYD_MS

const harKlient = client => client && typeof client.from === 'function'

// Nøglerne en fjernelse rører, og hvad de stod som før (undefined = stod ikke).
export function huskFoer(fjernet, rows) {
  const foer = {}
  for (const g of medAndre(rows).flatMap(grundeAf)) if (g?.key && !(g.key in foer)) foer[g.key] = fjernet?.[g.key]
  return foer
}
export function gendanFjernet(fjernet, foer) {
  const next = { ...(fjernet ?? {}) }
  for (const [key, value] of Object.entries(foer ?? {})) { if (value === undefined) delete next[key]; else next[key] = value }
  return next
}

// Markerer læst som markerBeskederLaest, men husker hvilke beskeder der var ulæste. [] ved enhver fejl.
export async function markerBeskederLaestMedId(client, athleteId, track) {
  if (!harKlient(client) || typeof athleteId !== 'string' || !athleteId) return []
  let ids = []
  try {
    let query = client.from('messages').select('id').eq('athlete_id', athleteId).eq('sender_role', 'athlete').eq('read_by_coach', false)
    if (track === 'teknik') query = query.eq('category', 'teknik')
    else if (track === 'besked') query = query.or('category.eq.besked,category.is.null')
    const { data, error } = await query
    if (!error && Array.isArray(data)) ids = data.map(r => r?.id).filter(id => id !== undefined && id !== null)
  } catch { ids = [] }
  await markerBeskederLaest(client, athleteId, track)
  return ids
}
export async function genaabnBeskeder(client, ids) {
  if (!harKlient(client) || !Array.isArray(ids) || !ids.length) return true
  try { const { error } = await client.from('messages').update({ read_by_coach: false }).in('id', ids); return !error } catch { return false }
}

// Markøren sættes til et millisekund før check-in'ens afsendelse; så er den afsendelse igen nyere end markøren.
export const checkinFoerMarkoer = signal => {
  const t = Date.parse(signal?.sent_at)
  return Number.isFinite(t) ? new Date(t - 1).toISOString() : null
}
export async function gendanCheckin(client, coachId, athleteId, signal) {
  const at = checkinFoerMarkoer(signal)
  if (!harKlient(client) || !coachId || !athleteId || !at) return false
  try {
    const { error } = await client.from('coach_signal_actions').upsert({ coach_id: coachId, athlete_id: athleteId, detector: CHECKIN_DETECTOR,
      signal_fingerprint: null, acknowledged_at: at, snoozed_until: null, updated_at: new Date().toISOString() }, { onConflict: 'coach_id,athlete_id,detector' })
    return !error
  } catch { return false }
}

// batch: { start, foer, beskeder: Promise<ids>[], checkins: { athleteId: signal } }. Databasedelen af en fortryd.
export async function fortrydDb({ batch, coachId, client }) {
  const ids = (await Promise.all(batch.beskeder ?? [])).flat()
  const beskederOk = await genaabnBeskeder(client, ids)
  let checkinOk = true
  for (const [athleteId, signal] of Object.entries(batch.checkins ?? {})) checkinOk = (await gendanCheckin(client, coachId, athleteId, signal)) && checkinOk
  // Ordre 4359: videoer, × gemte i databasen, åbnes igen.
  if (batch.videoer?.length) await gemVideoKryds(client, batch.videoer, null)
  return beskederOk && checkinOk
}
// Hele fortrydelsen: den gendannede husk gemmes i browseren og databasen rettes. Giver den gendannede husk.
export async function fortrydFjern({ batch, fjernet, coachId, client, storage }) {
  const next = gendanFjernet(fjernet, batch.foer)
  gemFjernet(coachId, next, storage)
  await fortrydDb({ batch, coachId, client })
  return next
}
