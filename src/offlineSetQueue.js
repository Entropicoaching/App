// ORDRE 280 · commit 4 — et sæt "Godkendt" uden net må ikke gå tabt. Samme
// mønster som readinessDraft.js/restPause.js: rene funktioner, storage
// sendes eksplicit (default globalThis.localStorage), enhver fejl (privat
// vindue, fuld storage) sluger sig selv i stedet for at vælte log-flowet.
// Én nøgle pr. atlet, med alle ventende sæt i ét objekt (exerciseId+
// setNumber+payload — præcis det logSet() allerede ville have skrevet til
// exercise_logs), så AthleteView kan sende dem igen når forbindelsen er der.
const OFFLINE_SET_QUEUE_PREFIX = 'entropi_offline_sets'

function offlineSetQueueKey(athleteId) {
  return `${OFFLINE_SET_QUEUE_PREFIX}:${athleteId}`
}

// Ukendte poster maa ikke stoppe en hel synkrunde.
function queueObject(parsed) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
  return Object.fromEntries(Object.entries(parsed).filter(([, value]) =>
    value && typeof value === 'object' && !Array.isArray(value)))
}

// Delvise kvitteringer uden clientId bruges stadig af de direkte skrivninger.
function sameQueuedSet(current, sent) {
  return !!current && (current.op || null) === (sent.op || null) &&
    (!sent.clientId || current.clientId === sent.clientId) &&
    JSON.stringify(current.payload ?? null) === JSON.stringify(sent.payload ?? null)
}

// Kun primitive tidsvaerdier maa naa sortering og Date.
// Ugyldig tid sorteres ved 0 og giver ingen opdigtet logged_at.
function queuedTime(value) {
  if (typeof value !== 'number' && typeof value !== 'string') return null
  if (typeof value === 'string' && !value.trim()) return null
  const time = new Date(value).getTime()
  return Number.isFinite(time) ? time : null
}

// Gamle talstrenge accepteres; defekte taellere starter ved 0.
function failureCount(value) {
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) value = Number(value)
  return Number.isSafeInteger(value) && value >= 0 ? value : 0
}

function readOfflineSetQueue(athleteId, storage) {
  try {
    if (!storage || !athleteId) return {}
    const raw = storage.getItem(offlineSetQueueKey(athleteId))
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return queueObject(parsed)
  } catch {
    return {}
  }
}

export function saveOfflineSet(athleteId, key, entry, storage = globalThis.localStorage) {
  try {
    if (!storage || !athleteId || !key) return false
    const queue = readOfflineSetQueue(athleteId, storage)
    // ORDRE 397: rækkefølgen er hvornår sættet FØRST blev logget; en "ret"
    // flytter det ikke bagerst. clientId (se newSetClientId) arves, så et
    // genforsøg altid sender samme række-id.
    const prev = queue[key]
    // Ordre 3181: Entropi 2 gemmer posten igen ved hvert tryk, før den sendes. Er det samme sæt
    // (samme værdier), følger afvisningstællingen med, så sættet kan parkeres efter N afvisninger
    // (noteOfflineSetFailure). En rettelse af værdierne starter stadig forfra.
    const sameSet = sameQueuedSet(prev, entry) && failureCount(prev.failures) > 0
    queue[key] = {
      ...entry,
      clientId: entry.clientId || prev?.clientId,
      queuedAt: prev?.queuedAt || Date.now(),
      ...(sameSet ? { failures: prev.failures, lastErrorCode: prev.lastErrorCode } : {}),
    }
    storage.setItem(offlineSetQueueKey(athleteId), JSON.stringify(queue))
    releaseParkedSet(athleteId, key, storage)
    return true
  } catch {
    return false
  }
}

// ORDRE 406 (O6 i docs/kritik-403): køens runde noterer en fejlet afsendelse på
// posten, så den kan logges én gang pr. fejlkode og parkeres efter N afviste
// forsøg. Kun hvis posten stadig er den der blev sendt (som clearOfflineSetIfSame);
// et nyt "Godkendt" eller en rettelse starter forfra. Returnerer { failures,
// newCode }: antal talte fejl og om fejlkoden er ny for posten.
export function noteOfflineSetFailure(athleteId, key, sent, code, { count = true } = {}, storage = globalThis.localStorage) {
  try {
    if (!storage || !athleteId || !key || !sent) return { failures: 0, newCode: false }
    const queue = readOfflineSetQueue(athleteId, storage)
    const current = queue[key]
    if (!sameQueuedSet(current, sent)) return { failures: 0, newCode: false }
    const newCode = current.lastErrorCode !== code
    const failures = Math.min(Number.MAX_SAFE_INTEGER, failureCount(current.failures) + (count ? 1 : 0))
    queue[key] = { ...current, failures, lastErrorCode: code }
    storage.setItem(offlineSetQueueKey(athleteId), JSON.stringify(queue))
    return { failures, newCode }
  } catch {
    return { failures: 0, newCode: true }
  }
}

export function loadOfflineSets(athleteId, storage = globalThis.localStorage) {
  return readOfflineSetQueue(athleteId, storage)
}

export function clearOfflineSet(athleteId, key, storage = globalThis.localStorage) {
  try {
    if (!storage || !athleteId || !key) return
    const queue = readOfflineSetQueue(athleteId, storage)
    if (!(key in queue)) return
    delete queue[key]
    storage.setItem(offlineSetQueueKey(athleteId), JSON.stringify(queue))
  } catch { /* et fejlet removeItem må ikke vælte sync-flowet */ }
}

export function countOfflineSets(athleteId, storage = globalThis.localStorage) {
  // ORDRE 397: en ventende sletning (fortryd uden net) er ikke et "sæt gemt
  // lokalt" for atleten.
  return Object.values(readOfflineSetQueue(athleteId, storage)).filter(e => e?.op !== 'delete').length
}

// ORDRE 397: fjern kun posten, hvis den stadig er den der blev sendt. Rettede
// atleten sættet (eller fortrød det) mens afsendelsen var undervejs, ligger
// den nyere post i køen og må ikke forsvinde med den gamle.
export function clearOfflineSetIfSame(athleteId, key, sent, storage = globalThis.localStorage) {
  try {
    if (!storage || !athleteId || !key || !sent) return
    const current = readOfflineSetQueue(athleteId, storage)[key]
    if (!current) return
    const same = sameQueuedSet(current, sent)
    if (same) clearOfflineSet(athleteId, key, storage)
  } catch { /* som clearOfflineSet */ }
}

// ORDRE 414 (O4 i docs/kritik-403): "fortryd" skriver sletningen i køen med det
// samme, i stedet for sættets post, og ikke først når sættets hængende
// skrivning er færdig. Dør appen imens, og nåede INSERT'et frem, sletter køens
// runde rækken ved næste åbning. rowId = det id rækken har eller kan have fået
// hos serveren; uden id er der intet at slette, og posten fjernes bare.
// Returnerer den lagte sletning (eller null).
export function queueUndoTombstone(athleteId, key, { exerciseId, setNumber, rowId }, storage = globalThis.localStorage) {
  if (!rowId) { clearOfflineSet(athleteId, key, storage); return null }
  const tombstone = { op: 'delete', exerciseId, setNumber, clientId: rowId, payload: null }
  // Bevar den sidste holdbare post, hvis lageret afviser erstatningen.
  if (!saveOfflineSet(athleteId, key, tombstone, storage)) return null
  return tombstone
}

// --- ORDRE 397: idempotens, rækkefølge, parkerede sæt, overlay -------------
// Se docs/OFFLINE-PAS.md. Stadig rene funktioner med storage som parameter.

// Klient-dannet række-id til exercise_logs.id (primærnøgle, UUID). Samme id
// ved hvert genforsøg ⇒ databasen afviser nummer to (23505) i stedet for at
// lave en dublet.
export function newSetClientId(cryptoImpl = globalThis.crypto) {
  if (cryptoImpl?.randomUUID) return cryptoImpl.randomUUID()
  const b = new Uint8Array(16)
  if (cryptoImpl?.getRandomValues) cryptoImpl.getRandomValues(b)
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256)
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

// ORDRE 401: et sæts tid er tidspunktet for "Godkendt", ikke for afsendelsen.
// logSet lægger logged_at i payloaden; poster lagt i køen før 401 har den
// ikke, så får de tiden da de kom i køen (samme øjeblik som "Godkendt").
export function queuedPayloadWithTime(entry) {
  const payload = entry?.payload
  if (!payload || payload.logged_at) return payload
  const time = queuedTime(entry.queuedAt)
  if (time === null) return payload
  return { ...payload, logged_at: new Date(time).toISOString() }
}

// Køens poster i den rækkefølge de blev logget: [[key, entry], ...].
export function orderedOfflineSets(athleteId, storage = globalThis.localStorage) {
  return Object.entries(readOfflineSetQueue(athleteId, storage))
    .sort((a, b) => (queuedTime(a[1]?.queuedAt) ?? 0) - (queuedTime(b[1]?.queuedAt) ?? 0))
}

// Sæt-nøgler der venter på net (sletninger tæller ikke som "sæt der venter").
export function pendingSetKeys(athleteId, storage = globalThis.localStorage) {
  return Object.entries(readOfflineSetQueue(athleteId, storage))
    .filter(([, e]) => e?.op !== 'delete')
    .map(([k]) => k)
}

// Sæt der ALDRIG kan gemmes (øvelsen er slettet af coachen: 23503). Flyttes
// hertil fra køen, så flush ikke prøver for evigt, men slettes aldrig af sig
// selv: atleten ser dem og kan give tallene videre til coachen.
const PARKED_PREFIX = 'entropi_offline_sets_parkeret'

export function parkOfflineSet(athleteId, key, entry, reason, storage = globalThis.localStorage) {
  try {
    if (!storage || !athleteId || !key) return false
    const k = `${PARKED_PREFIX}:${athleteId}`
    const current = readOfflineSetQueue(athleteId, storage)[key]
    if (current && !sameQueuedSet(current, entry)) return false
    const parked = loadParkedSets(athleteId, storage)
    parked[key] = { ...entry, reason, parkedAt: Date.now() }
    storage.setItem(k, JSON.stringify(parked))
    clearOfflineSetIfSame(athleteId, key, entry, storage)
    return true
  } catch {
    return false
  }
}

// Ordre 3814: en ny godkendelse, et spring eller en fortrydelse på samme plads afløser
// den parkerede post; den nye post ligger nu i køen. Fejler oprydningen, står køposten stadig.
function releaseParkedSet(athleteId, key, storage) {
  try {
    const parked = loadParkedSets(athleteId, storage)
    if (!Object.hasOwn(parked, key)) return
    delete parked[key]
    storage.setItem(`${PARKED_PREFIX}:${athleteId}`, JSON.stringify(parked))
  } catch { /* Køposten er gemt; den parkerede bliver stående. */ }
}

export function loadParkedSets(athleteId, storage = globalThis.localStorage) {
  try {
    if (!storage || !athleteId) return {}
    const raw = storage.getItem(`${PARKED_PREFIX}:${athleteId}`)
    const parsed = raw ? JSON.parse(raw) : {}
    return queueObject(parsed)
  } catch {
    return {}
  }
}

// Lægger køens ventende sæt oven på rækker fra serveren/øjebliksbilledet:
// en ventende værdi er nyere end serverens (den er ikke sendt endnu), et
// ventende sæt uden række vises som optimistisk, og en ventende sletning
// skjuler rækken. Ren funktion; bruges ved hentning og ved offline-start.
export function overlayQueuedSets(rows, queue, athleteId) {
  const out = [...(rows || [])]
  for (const [key, entry] of Object.entries(queue || {})) {
    if (!entry) continue
    const { exerciseId, setNumber } = entry
    const idx = out.findIndex(l => l.exercise_id === exerciseId && l.set_number === setNumber)
    if (entry.op === 'delete') {
      if (idx >= 0) out.splice(idx, 1)
      continue
    }
    if (idx >= 0) {
      out[idx] = { ...out[idx], ...entry.payload }
    } else {
      out.push({
        id: `optimistic_${key}`, exercise_id: exerciseId, athlete_id: athleteId, set_number: setNumber,
        ...entry.payload, _optimistic: true,
      })
    }
  }
  return out
}

// --- ORDRE 456 (A3 i docs/kritik-446): vurderinger af passet -----------------
// "Hvordan gik det? 1-5" uden net gik tabt. Nu ligger vurderingen på telefonen
// (én pr. pas, nyeste vinder), til sessions-rækken har fået den. Samme regler
// som sæt-køen: rene funktioner, storage som parameter, fejl sluger sig selv.
const RATING_PREFIX = 'entropi_offline_vurderinger'

function readRatingQueue(athleteId, storage) {
  try {
    if (!storage || !athleteId) return {}
    const raw = storage.getItem(`${RATING_PREFIX}:${athleteId}`)
    const parsed = raw ? JSON.parse(raw) : {}
    return queueObject(parsed)
  } catch {
    return {}
  }
}

export function saveQueuedRating(athleteId, sessionId, { rating, comment = null }, storage = globalThis.localStorage) {
  try {
    if (!storage || !athleteId || !sessionId || !rating) return false
    const queue = readRatingQueue(athleteId, storage)
    queue[sessionId] = { rating, comment: comment || null, queuedAt: Date.now() }
    storage.setItem(`${RATING_PREFIX}:${athleteId}`, JSON.stringify(queue))
    return true
  } catch {
    return false
  }
}

export function loadQueuedRatings(athleteId, storage = globalThis.localStorage) {
  return readRatingQueue(athleteId, storage)
}

// Fjern kun, hvis det stadig er den vurdering, der blev sendt.
export function clearQueuedRatingIfSame(athleteId, sessionId, sent, storage = globalThis.localStorage) {
  try {
    if (!storage || !athleteId || !sessionId || !sent) return
    const queue = readRatingQueue(athleteId, storage)
    const cur = queue[sessionId]
    if (!cur || cur.rating !== sent.rating || (cur.comment || null) !== (sent.comment || null)) return
    delete queue[sessionId]
    storage.setItem(`${RATING_PREFIX}:${athleteId}`, JSON.stringify(queue))
  } catch { /* som clearOfflineSet */ }
}

// Ordre 3613: en vurdering, serveren altid afviser, flyttes hertil fra køen
// (samme regel som parkOfflineSet), så de senere i køen kan sendes.
const PARKED_RATING_PREFIX = 'entropi_offline_vurderinger_parkeret'

export function parkQueuedRating(athleteId, sessionId, sent, reason, storage = globalThis.localStorage) {
  try {
    if (!storage || !athleteId || !sessionId || !sent) return false
    const cur = readRatingQueue(athleteId, storage)[sessionId]
    if (!cur || cur.rating !== sent.rating || (cur.comment || null) !== (sent.comment || null)) return false
    const parked = loadParkedRatings(athleteId, storage)
    parked[sessionId] = { ...cur, reason, parkedAt: Date.now() }
    storage.setItem(`${PARKED_RATING_PREFIX}:${athleteId}`, JSON.stringify(parked))
    clearQueuedRatingIfSame(athleteId, sessionId, sent, storage)
    return true
  } catch {
    return false
  }
}

export function loadParkedRatings(athleteId, storage = globalThis.localStorage) {
  try {
    if (!storage || !athleteId) return {}
    const raw = storage.getItem(`${PARKED_RATING_PREFIX}:${athleteId}`)
    return queueObject(raw ? JSON.parse(raw) : {})
  } catch {
    return {}
  }
}

// Ventende vurderinger lagt oven på ugerne (programmet eller øjebliksbilledet),
// så "din uge" og coachens-linjen viser dem, før de er sendt. Ren funktion.
export function overlayQueuedRatings(weeks, queue) {
  const ids = Object.keys(queue || {})
  if (!ids.length) return weeks
  return (weeks || []).map(w => ({
    ...w,
    sessions: (w.sessions || []).map(s => queue[s.id] ? { ...s, athlete_rating: queue[s.id].rating, athlete_comment: queue[s.id].comment ?? s.athlete_comment ?? null } : s),
  }))
}

// --- ORDRE 456 (A5 i docs/kritik-446): rekord-rækker til personal_records ----
// En rekord, hvis sæt ER sendt, men hvis række i personal_records endnu ikke er
// skrevet (appen lukket imellem, eller nettet døde). Nøglen er (øvelse, vægt,
// reps), så samme rekord aldrig står to gange.
const RECORD_PREFIX = 'entropi_offline_rekorder'

export const recordKey = (pr) => `${String(pr?.exercise_name || '').trim().toLowerCase()}|${Number(pr?.weight)}|${Number(pr?.reps)}`

function readRecordQueue(athleteId, storage) {
  try {
    if (!storage || !athleteId) return {}
    const raw = storage.getItem(`${RECORD_PREFIX}:${athleteId}`)
    const parsed = raw ? JSON.parse(raw) : {}
    return queueObject(parsed)
  } catch {
    return {}
  }
}

export function saveQueuedRecord(athleteId, pr, storage = globalThis.localStorage) {
  try {
    if (!storage || !athleteId || !pr?.exercise_name || !(Number(pr.weight) > 0) || !(Number(pr.reps) > 0)) return false
    const queue = readRecordQueue(athleteId, storage)
    queue[recordKey(pr)] = { exercise_name: pr.exercise_name, weight: Number(pr.weight), reps: Number(pr.reps) }
    storage.setItem(`${RECORD_PREFIX}:${athleteId}`, JSON.stringify(queue))
    return true
  } catch {
    return false
  }
}

export function loadQueuedRecords(athleteId, storage = globalThis.localStorage) {
  return readRecordQueue(athleteId, storage)
}

export function clearQueuedRecord(athleteId, key, storage = globalThis.localStorage) {
  try {
    if (!storage || !athleteId || !key) return
    const queue = readRecordQueue(athleteId, storage)
    if (!(key in queue)) return
    delete queue[key]
    storage.setItem(`${RECORD_PREFIX}:${athleteId}`, JSON.stringify(queue))
  } catch { /* som clearOfflineSet */ }
}
