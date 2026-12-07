import { LIFTS } from '../meetModel.mjs'
import { emptyResults, validResults } from './athleteMeetModel.mjs'

// Ordre 3212: nøglen er atlet og stævne. Planversionen (v1) skiftede nøgle, hver gang coachen rettede planen.
const PREFIX = 'entropi2:staevne:atlet:v2:'
const LEGACY_PREFIX = 'entropi2:staevne:atlet:v1:'
const id = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 128

function keyFor(prefix, parts) {
  if (!parts.every(id)) return null
  try { return prefix + parts.map(encodeURIComponent).join(':') }
  catch { return null }
}

export const draftKey = (athleteId, meetId) => keyFor(PREFIX, [athleteId, meetId])
const legacyKey = (athleteId, meetId, planRevision) => keyFor(LEGACY_PREFIX, [athleteId, meetId, planRevision])

function validKey(key) {
  if (typeof key !== 'string' || !key.startsWith(PREFIX)) return false
  try {
    const parts = key.slice(PREFIX.length).split(':').map(decodeURIComponent)
    return parts.length === 2 && draftKey(...parts) === key
  } catch { return false }
}

const validFingerprint = fingerprint => typeof fingerprint === 'string' && fingerprint.length > 0 && fingerprint.length <= 20000
const storageFor = supplied => supplied === undefined ? globalThis.localStorage : supplied
const clean = results => Object.fromEntries(['squat', 'bench', 'deadlift'].map(lift => [lift, [...results[lift]]]))
const fresh = status => ({ status, results: emptyResults() })
const validRaw = raw => {
  if (typeof raw !== 'string' || raw.length > 50000) return false
  try {
    const value = JSON.parse(raw)
    return value?.version === 1 && validResults(value.results) && validFingerprint(value.plan)
  } catch { return false }
}

// En afgørelse følger med, når samme løft har samme forsøg med samme vægt i den rettede plan.
// Ændret vægt eller fjernet løft lægger kun de berørte afgørelser til side.
function carryOver(before, after, results) {
  let old, next
  try { old = JSON.parse(before); next = JSON.parse(after) } catch { return null }
  const lifts = Object.keys(LIFTS)
  if (!Array.isArray(old) || !Array.isArray(next) || old.length !== lifts.length || next.length !== lifts.length) return null
  let dropped = false
  const carried = Object.fromEntries(lifts.map((lift, i) => [lift, [0, 1, 2].map(index => {
    const outcome = results[lift][index]
    if (outcome === 'pending') return outcome
    const kg = plan => plan?.status === 'ready' && Array.isArray(plan.attempts) ? plan.attempts[index] : undefined
    if (typeof kg(next[i]) === 'number' && kg(old[i]) === kg(next[i])) return outcome
    dropped = true
    return 'pending'
  })]))
  return { status: dropped ? 'replanned-partial' : 'replanned', results: carried }
}

// No storage access at import time. Reads and writes are limited to one exact key.
export function loadDraft(key, fingerprint, supplied) {
  if (!validKey(key) || !validFingerprint(fingerprint)) return fresh('unavailable')
  try {
    const raw = storageFor(supplied).getItem(key)
    if (raw === null) return fresh('empty')
    if (!validRaw(raw)) return fresh('unavailable')
    const value = JSON.parse(raw)
    if (value.plan !== fingerprint) return carryOver(value.plan, fingerprint, clean(value.results)) ?? fresh('changed')
    return { status: 'saved', results: clean(value.results) }
  } catch { return fresh('unavailable') }
}

// En kladde under den gamle planversionsnøgle flyttes én gang til den nye nøgle. Findes den nye, røres intet.
export function moveLegacyDraft(athleteId, meetId, planRevision, supplied) {
  const key = draftKey(athleteId, meetId), old = legacyKey(athleteId, meetId, planRevision)
  if (!key || !old) return false
  try {
    const storage = storageFor(supplied)
    if (storage.getItem(key) !== null) return false
    const raw = storage.getItem(old)
    if (!validRaw(raw)) return false
    storage.setItem(key, raw)
    storage.removeItem(old)
    return true
  } catch { return false }
}

export function saveDraft(key, fingerprint, results, supplied) {
  if (!validKey(key) || !validFingerprint(fingerprint) || !validResults(results)) return false
  try {
    storageFor(supplied).setItem(key, JSON.stringify({ version: 1, plan: fingerprint, results: clean(results) }))
    return true
  } catch { return false }
}

export function clearDraft(key, supplied) {
  if (!validKey(key)) return false
  try { storageFor(supplied).removeItem(key); return true }
  catch { return false }
}
