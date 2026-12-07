// 3202 (3172 målte det): på dårligt net gik et måltid tabt, og atleten skulle logge
// igen selv. Nu får hver ny kostlinje et id fra telefonen (samme mønster som sættets
// ordre 397). Svarer serveren ikke, ligger rækken her i localStorage pr. atlet og sendes
// igen ved online, Prøv igen eller næste åbning. Samme id hver gang, så et
// genforsøg, der allerede landede, afvises med 23505 og aldrig bliver til to rækker,
// heller ikke fra to faner. Ingen løkke: der sendes kun ved de tre hændelser.
import { runGuardedWrite } from '../../athleteWriteGuard.js'

const PREFIX = 'entropi_offline_meals:'
const FIELDS = ['meal', 'kcal', 'protein', 'carb', 'fat']
const MAX = 100
const listeners = new Set()
const clients = new Map()
const flushing = new Map()
let onlineBound = false

const store = () => { try { return typeof localStorage === 'undefined' ? null : localStorage } catch { return null } }
const key = athleteId => PREFIX + athleteId
const validRow = (row, athleteId) => row && typeof row.id === 'string' && row.id.length >= 8 && row.athlete_id === athleteId
  && typeof row.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.date) && typeof row.meal === 'string'

export function clientMealId() {
  try { if (typeof crypto?.randomUUID === 'function') return crypto.randomUUID() } catch { /* ældre browser */ }
  const hex = n => Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join('')
  return `${hex(8)}-${hex(4)}-4${hex(3)}-${'89ab'[Math.floor(Math.random() * 4)]}${hex(3)}-${hex(12)}`
}

const counts = new Map()
export function readMealQueue(athleteId) {
  if (!athleteId) return []
  let list = []
  try {
    const raw = JSON.parse(store()?.getItem(key(athleteId)) ?? '[]')
    list = Array.isArray(raw) ? raw.filter(row => validRow(row, athleteId)) : []
  } catch { list = [] }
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
  const list = readMealQueue(row.athlete_id).filter(item => item.id !== row.id)
  const clean = { id: row.id, athlete_id: row.athlete_id, date: row.date }
  for (const f of FIELDS) clean[f] = row[f]
  return writeQueue(row.athlete_id, [...list, clean]) && readMealQueue(row.athlete_id).some(item => item.id === row.id)
}

export function rememberMealClient(athleteId, client) {
  if (athleteId && client) clients.set(athleteId, client)
  bindOnline()
}

const duplicate = error => error?.code === '23505' || /duplicate key/i.test(String(error?.message ?? ''))

// Sender køen én gang, række for række, med samme id som første forsøg. Kører
// allerede en sending for atleten i denne fane, gives den samme tilbage.
export function flushMealQueue(athleteId, client = clients.get(athleteId)) {
  if (!athleteId || !client) return Promise.resolve({ sent: 0, left: readMealQueue(athleteId).length })
  if (flushing.has(athleteId)) return flushing.get(athleteId)
  const run = (async () => {
    let sent = 0
    for (const row of readMealQueue(athleteId)) {
      let lastError = null
      const ok = await runGuardedWrite(() => client.from('meal_logs').insert(row), error => { lastError = error })
      if (ok || duplicate(lastError)) {
        writeQueue(athleteId, readMealQueue(athleteId).filter(item => item.id !== row.id))
        sent++
        continue
      }
      // Stadig intet net: resten venter til næste hændelse. Serveren afviste: rækken
      // bliver stående med beskeden og prøves først igen ved næste hændelse.
      if (isNetworkError(lastError)) break
    }
    return { sent, left: readMealQueue(athleteId).length }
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
export function resetMealQueueForTests() { counts.clear(); clients.clear(); flushing.clear(); listeners.clear(); onlineBound = false }
