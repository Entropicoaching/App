// 3202 (3172 målte det): på dårligt net gik et måltid tabt, og atleten skulle logge
// igen selv. Nu får hver ny kostlinje et id fra telefonen (samme mønster som sættets
// ordre 397). Svarer serveren ikke, ligger rækken her i localStorage pr. atlet og sendes
// igen ved online, Prøv igen eller næste åbning. Samme id hver gang, så et
// genforsøg, der allerede landede, afvises med 23505 og aldrig bliver til to rækker,
// heller ikke fra to faner. Ingen løkke: der sendes kun ved de tre hændelser.
// 3223 (F12): samme kø bærer også "færdig for i dag" (kind 'kost_done'), når dagens række i
// tracking_daily_v1 ikke kunne gemmes. Det sendes ved de samme tre hændelser og tælles ikke
// som et måltid.
import { runGuardedWrite } from '../../athleteWriteGuard.js'
import { saveDaily } from '../u7/dayData.mjs'

const PREFIX = 'entropi_offline_meals:'
const FIELDS = ['meal', 'kcal', 'protein', 'carb', 'fat']
const REJECTED = 'entropi_rejected_meals:'
const MAX = 100
const listeners = new Set()
const clients = new Map()
const flushing = new Map()
let onlineBound = false

const store = () => { try { return typeof localStorage === 'undefined' ? null : localStorage } catch { return null } }
const key = athleteId => PREFIX + athleteId
const validRow = (row, athleteId) => row && typeof row.id === 'string' && row.id.length >= 8 && row.athlete_id === athleteId
  && typeof row.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.date) && typeof row.meal === 'string'
const DONE = 'kost_done'
const doneId = date => DONE + ':' + date
const validDone = (row, athleteId) => row?.kind === DONE && row.athlete_id === athleteId && typeof row.date === 'string'
  && /^\d{4}-\d{2}-\d{2}$/.test(row.date) && row.id === doneId(row.date) && Number.isFinite(Date.parse(row.kost_done_at))

export function clientMealId() {
  try { if (typeof crypto?.randomUUID === 'function') return crypto.randomUUID() } catch { /* ældre browser */ }
  const hex = n => Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join('')
  return `${hex(8)}-${hex(4)}-4${hex(3)}-${'89ab'[Math.floor(Math.random() * 4)]}${hex(3)}-${hex(12)}`
}

const counts = new Map()
// Hele køen: måltider og færdigmærker. Skrivninger går altid ud fra den, så intet tabes.
function readAll(athleteId) {
  if (!athleteId) return []
  try {
    const raw = JSON.parse(store()?.getItem(key(athleteId)) ?? '[]')
    return Array.isArray(raw) ? raw.filter(row => validDone(row, athleteId) || (row?.kind === undefined && validRow(row, athleteId))) : []
  } catch { return [] }
}
export function readMealQueue(athleteId) {
  if (!athleteId) return []
  const list = readAll(athleteId).filter(row => row.kind === undefined)
  counts.set(athleteId, list.length)
  return list
}

// Til visningen: tallet holdes i hukommelsen, så en tegning ikke læser lageret.
export function mealQueueCount(athleteId) {
  if (!athleteId) return 0
  return counts.has(athleteId) ? counts.get(athleteId) : readMealQueue(athleteId).length
}

function writeQueue(athleteId, list) {
  try {
    const s = store()
    if (!s) return false
    if (list.length || typeof s.removeItem !== 'function') s.setItem(key(athleteId), JSON.stringify(list.slice(-MAX)))
    else s.removeItem(key(athleteId))
    return true
  } catch { return false }
  finally { counts.delete(athleteId); for (const fn of listeners) fn() }
}

export function subscribeMealQueue(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

// Kun en ren netfejl (fetch nåede ikke frem: supabase-js giver { code: '', message:
// 'TypeError: Failed to fetch' }) kommer i kø. Et andet kast eller 30 s loftet er
// uafklaret som før, og har serveren svaret med en kode, sendes rækken ikke igen.
export function isNetworkError(error) {
  if (!error) return false
  if (error instanceof TypeError) return true
  if (error instanceof Error) return false
  const code = typeof error.code === 'string' ? error.code.trim() : ''
  return !code && /failed to fetch|networkerror|network request failed|load failed/i.test(String(error.message ?? ''))
}

// Lægger en række i kø. Returnerer true, hvis den nu ligger på telefonen.
export function queueMeal(client, row) {
  if (!validRow(row, row?.athlete_id)) return false
  if (client) clients.set(row.athlete_id, client)
  bindOnline()
  const list = readAll(row.athlete_id).filter(item => item.id !== row.id)
  // 3471: er køen fuld, siger vi nej, så skærmen viser "blev ikke gemt" i stedet for at kappe lydløst.
  if (list.length >= MAX) return false
  const clean = { id: row.id, athlete_id: row.athlete_id, date: row.date }
  for (const f of FIELDS) clean[f] = row[f]
  return writeQueue(row.athlete_id, [...list, clean]) && readMealQueue(row.athlete_id).some(item => item.id === row.id)
}

// 3817: et måltid, atleten fjerner, er hentet fra serveren; en kopi i køen er altså et tabt svar,
// der landede. Den tages ud, så næste sending ikke lægger det fjernede måltid tilbage.
export function dropQueuedMeal(athleteId, id) {
  if (readAll(athleteId).some(item => item.id === id)) writeQueue(athleteId, readAll(athleteId).filter(item => item.id !== id))
}

export function rememberMealClient(athleteId, client) {
  if (athleteId && client) clients.set(athleteId, client)
  bindOnline()
}

// 3223: "færdig for i dag" for en dag lægges i køen (højst ét pr. dag).
export function queueDayDone(client, athleteId, date, at) {
  const row = { id: doneId(date), kind: DONE, athlete_id: athleteId, date, kost_done_at: at }
  if (!validDone(row, athleteId)) return false
  if (client) clients.set(athleteId, client)
  bindOnline()
  const rest = readAll(athleteId).filter(item => item.id !== row.id)
  if (rest.length >= MAX) return false
  return writeQueue(athleteId, [...rest, row]) && isDayDoneQueued(athleteId, date)
}
export const isDayDoneQueued = (athleteId, date) => readAll(athleteId).some(item => item.id === doneId(date))
export function dropDayDone(athleteId, date) {
  if (isDayDoneQueued(athleteId, date)) writeQueue(athleteId, readAll(athleteId).filter(item => item.id !== doneId(date)))
}

// 3471/3499: kun en varig afvisning (400, 409, 422), som et nyt forsøg ikke ændrer, tager
// rækken ud. 401 (udløbet login), 403, 408, 429 og 5xx bliver i køen og prøves igen.
// supabase-js lægger status på svaret, ikke på fejlen; flushMealQueue giver den med.
// Uden status tæller kun Postgres-klasse 22 (data) og 23 (integritet), som PostgREST giver 400/409.
const PERMANENT = new Set([400, 409, 422])
export function isRejection(error, responseStatus) {
  if (!error || isNetworkError(error)) return false
  const status = Number(responseStatus) || Number(error.status)
  if (status > 0) return PERMANENT.has(status)
  const code = typeof error.code === 'string' ? error.code.trim() : ''
  return /^2[23][0-9A-Z]{3}$/.test(code)
}

// Afviste måltider gemmes (kun navnet), til skærmen har vist beskeden én gang.
// 3530: som køtallet læses lageret kun første gang pr. atlet; en ny montering af skærmen læser hukommelsen.
const rejected = new Map()
export function readRejectedMeals(athleteId) {
  if (!athleteId) return []
  if (!rejected.has(athleteId)) {
    let list = []
    try {
      const raw = JSON.parse(store()?.getItem(REJECTED + athleteId) ?? '[]')
      if (Array.isArray(raw)) list = raw.filter(name => typeof name === 'string')
    } catch { /* ulæseligt lager tæller som tomt */ }
    rejected.set(athleteId, list)
  }
  return [...rejected.get(athleteId)]
}
export function clearRejectedMeals(athleteId) {
  rejected.set(athleteId, [])
  try { store()?.removeItem?.(REJECTED + athleteId) } catch { /* ingen lager */ }
}
function noteRejected(athleteId, meal) {
  const list = [...readRejectedMeals(athleteId), String(meal).slice(0, 80)].slice(-20)
  rejected.set(athleteId, list)
  try { store()?.setItem(REJECTED + athleteId, JSON.stringify(list)) } catch { /* ingen lager */ }
}

const duplicate = error => error?.code === '23505' || /duplicate key/i.test(String(error?.message ?? ''))

// Sender køen én gang, række for række, med samme id som første forsøg. Kører
// allerede en sending for atleten i denne fane, gives den samme tilbage.
export function flushMealQueue(athleteId, client = clients.get(athleteId)) {
  if (!athleteId || !client) return Promise.resolve({ sent: 0, left: readMealQueue(athleteId).length, rejected: [] })
  if (flushing.has(athleteId)) return flushing.get(athleteId)
  const run = (async () => {
    let sent = 0
    const rejected = []
    for (const row of readAll(athleteId)) {
      if (row.kind === DONE) {
        // Uden tabellen er telefonens mærke det hele (som i U6); en fejl venter til næste hændelse.
        let state = 'error'
        try { state = await saveDaily({ client, athleteId, date: row.date, patch: { kost_done_at: row.kost_done_at } }) } catch { state = 'error' }
        if (state === 'saved' || state === 'missing') dropDayDone(athleteId, row.date)
        continue
      }
      // 3817: fjernet, mens sendingen kørte; må ikke indsættes igen.
      if (!readAll(athleteId).some(item => item.id === row.id)) continue
      let lastError = null, status = 0
      const ok = await runGuardedWrite(async () => {
        const res = await client.from('meal_logs').insert(row)
        status = Number(res?.status) || 0
        return res
      }, error => { lastError = error })
      if (ok || duplicate(lastError)) {
        writeQueue(athleteId, readAll(athleteId).filter(item => item.id !== row.id))
        sent++
        continue
      }
      // Stadig intet net: resten venter til næste hændelse. Serveren afviste (3471): rækken
      // tages ud af køen og atleten får én besked. Andre fejl prøves igen ved næste hændelse.
      if (isNetworkError(lastError)) break
      if (isRejection(lastError, status)) {
        writeQueue(athleteId, readAll(athleteId).filter(item => item.id !== row.id))
        noteRejected(athleteId, row.meal)
        rejected.push(row.meal)
      }
    }
    return { sent, left: readMealQueue(athleteId).length, rejected }
  })()
  flushing.set(athleteId, run)
  run.finally(() => flushing.delete(athleteId)).catch(() => {})
  return run
}

export const isMealQueued = (athleteId, id) => readMealQueue(athleteId).some(item => item.id === id)

function bindOnline() {
  if (onlineBound || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return
  onlineBound = true
  window.addEventListener('online', () => { for (const athleteId of clients.keys()) void flushMealQueue(athleteId) })
}

// Kun til prøver.
export function resetMealQueueForTests() { counts.clear(); rejected.clear(); clients.clear(); flushing.clear(); listeners.clear(); onlineBound = false }
