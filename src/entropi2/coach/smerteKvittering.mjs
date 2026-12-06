// Ordre 1711 (Marc 18. nov.: "coachens opgaver er lidt off"): coachen kan kvittere en smerte- eller
// ømhedsadvarsel. Advarslen bygges kun i klienten, så kvitteringen gemmes lokalt i browseren pr. coach,
// atlet og advarselstype med det seneste niveau og den seneste dato, den dækkede. Ny eller højere smerte
// viser advarslen igen. Ingen ny tabel, ingen RPC; tærsklerne for advarslerne er uændrede. Ordre 2926: browserens
// lager er nu kun den hurtige visning; kvitteringen gemmes også hos coachen i databasen (se nedenfor).
export const smerteNoegle = coachId => `entropi2:smerte-kvittering:${coachId}`
const storageFor = supplied => supplied === undefined ? globalThis.localStorage : supplied
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value)

export function markFor(kind, found) {
  return { kind, date: found.date ?? null, level: found.pain ?? found.days ?? null }
}

export function erKvitteret(kvitteringer, athleteId, mark) {
  const entry = plain(kvitteringer) && plain(kvitteringer[athleteId]) ? kvitteringer[athleteId][mark?.kind] : null
  if (!plain(entry)) return false
  const nyere = typeof mark.date === 'string' && typeof entry.date === 'string' && mark.date > entry.date
  const hoejere = Number.isFinite(mark.level) && Number.isFinite(entry.level) && mark.level > entry.level
  return !nyere && !hoejere
}

// Ordre 2747: mark.also er de marker, der vises i samme advarsel (en besked samme dag); de kvitteres med.
export const medKvittering = (kvitteringer, athleteId, mark) => ({ ...kvitteringer,
  [athleteId]: { ...(plain(kvitteringer?.[athleteId]) ? kvitteringer[athleteId] : {}),
    ...Object.fromEntries([mark, ...(Array.isArray(mark.also) ? mark.also : [])].map(m => [m.kind, { date: m.date ?? null, level: m.level ?? null }])) } })

export function indlaesKvitteringer(coachId, supplied) {
  if (typeof coachId !== 'string' || !coachId) return {}
  try {
    const raw = storageFor(supplied).getItem(smerteNoegle(coachId))
    if (typeof raw !== 'string' || raw.length > 50000) return {}
    const value = JSON.parse(raw)
    return plain(value) ? value : {}
  } catch {
    return {}
  }
}

// Ordre 2926 (2916 fund 3): kvitteringen følger coachen til en anden enhed. Den gemmes i den eksisterende
// coach_signal_actions (RLS: kun coachen selv og kun for egne atleter; atleten læser den aldrig) under en egen
// detector, som ingen træningssignal bruger, så Set og Udsæt i indbakken og briefingen er uberørte.
// signal_fingerprint bærer atletens kvittering som gyldig JSON. Lykkes læsning eller skrivning ikke, bruges
// browserens lager som i dag. Ingen ny tabel, ingen ny kolonne.
export const SMERTE_DETECTOR = 'entropi2_smerte_kvittering'
const SIGNAL_TABLE = 'coach_signal_actions'
const fraFingerprint = text => {
  if (typeof text !== 'string' || text.length > 5000) return null
  try { const value = JSON.parse(text); return plain(value) ? value : null } catch { return null }
}
// Senere dato vinder; samme dato giver det højeste niveau, så en kvittering aldrig dækker mindre end før.
const stoerst = (a, b) => {
  if (!plain(a)) return plain(b) ? b : null
  if (!plain(b)) return a
  const da = typeof a.date === 'string' ? a.date : '', db = typeof b.date === 'string' ? b.date : ''
  if (da !== db) return da > db ? a : b
  return (Number.isFinite(b.level) ? b.level : -Infinity) > (Number.isFinite(a.level) ? a.level : -Infinity) ? b : a
}
export function fletKvitteringer(a, b) {
  const out = {}
  for (const source of [a, b]) {
    if (!plain(source)) continue
    for (const [athleteId, kinds] of Object.entries(source)) {
      if (!plain(kinds)) continue
      const merged = { ...(out[athleteId] ?? {}) }
      for (const [kind, entry] of Object.entries(kinds)) {
        const best = stoerst(merged[kind], entry)
        if (best) merged[kind] = { date: best.date ?? null, level: best.level ?? null }
      }
      out[athleteId] = merged
    }
  }
  return out
}
export function kvitteringerFraRaekker(rows) {
  const out = {}
  for (const row of Array.isArray(rows) ? rows : []) {
    if (row?.detector !== undefined && row.detector !== SMERTE_DETECTOR) continue
    const kinds = typeof row?.athlete_id === 'string' && row.athlete_id ? fraFingerprint(row.signal_fingerprint) : null
    if (kinds) out[row.athlete_id] = fletKvitteringer({}, { x: kinds }).x ?? {}
  }
  return out
}
export function kvitteringRaekke(coachId, athleteId, kvitteringer, now = new Date()) {
  const kinds = plain(kvitteringer?.[athleteId]) ? kvitteringer[athleteId] : {}
  const at = now.toISOString()
  return { coach_id: coachId, athlete_id: athleteId, detector: SMERTE_DETECTOR, signal_fingerprint: JSON.stringify(kinds),
    acknowledged_at: at, snoozed_until: null, updated_at: at }
}
const harKlient = client => client && typeof client.from === 'function'
export async function hentKvitteringerDb(client, coachId) {
  if (!harKlient(client) || typeof coachId !== 'string' || !coachId) return null
  try {
    const { data, error } = await client.from(SIGNAL_TABLE).select('athlete_id,detector,signal_fingerprint')
      .eq('coach_id', coachId).eq('detector', SMERTE_DETECTOR)
    return error || !Array.isArray(data) ? null : kvitteringerFraRaekker(data)
  } catch {
    return null
  }
}
export async function gemKvitteringDb(client, coachId, athleteId, kvitteringer, now) {
  if (!harKlient(client) || typeof coachId !== 'string' || !coachId || typeof athleteId !== 'string' || !athleteId) return false
  try {
    const { error } = await client.from(SIGNAL_TABLE).upsert(kvitteringRaekke(coachId, athleteId, kvitteringer, now),
      { onConflict: 'coach_id,athlete_id,detector' })
    return !error
  } catch {
    return false
  }
}

export function gemKvitteringer(coachId, kvitteringer, supplied) {
  if (typeof coachId !== 'string' || !coachId) return false
  try {
    storageFor(supplied).setItem(smerteNoegle(coachId), JSON.stringify(kvitteringer))
    return true
  } catch {
    return false
  }
}
