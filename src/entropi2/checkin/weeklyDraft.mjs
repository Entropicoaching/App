// Local-only draft contract. Importing this module never reads or writes storage.
export const COMMENT_LIMIT = 2000
// Ordre 4156: smertested (fri tekst, kun ved smerte 1 til 10), kropsvægt som tastet ("82,4") og vejedagen.
export const PAIN_WHERE_LIMIT = 120
export const FIELDS = ['sleep', 'energy', 'stress', 'pain', 'painWhere', 'weight', 'weightDay', 'comment']
const ranges = { sleep: [0, 24, 0.5], energy: [1, 5, 1], stress: [1, 5, 1], pain: [0, 10, 1] }
export const WEIGHT_MIN = 30
export const WEIGHT_MAX = 250

export function emptyDraft() {
  return { sleep: '', energy: '', stress: '', pain: '', painWhere: '', weight: '', weightDay: '', comment: '' }
}

// "82,4", "82.4" og " 82 " er samme tal; højst to decimaler. null for tomt eller ikke et tal.
export function parseWeight(value) {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!/^\d{1,4}([.,]\d{1,2})?$/.test(text)) return null
  return Number(text.replace(',', '.'))
}

// Beskeden til atleten, eller null når feltet er tomt eller i orden. Samme grænser som logWeight (30 til 250 kg).
export function weightError(value) {
  if (typeof value !== 'string' || !value.trim()) return null
  const text = value.trim()
  const kg = parseWeight(text)
  // Et tal med fortegn eller for mange cifre er et tal, bare urimeligt; alt andet er ikke et tal.
  if (kg === null && !/^-?\d+([.,]\d{1,2})?$/.test(text)) return 'Skriv vægten som et tal, fx 82,4.'
  if (kg === null || kg < WEIGHT_MIN || kg > WEIGHT_MAX) return `Tjek vægten. Den skal være mellem ${WEIGHT_MIN} og ${WEIGHT_MAX} kg, fx 82,4.`
  return null
}

export function draftKey(athleteId, weekStart) {
  if (typeof athleteId !== 'string' || !athleteId.trim() || athleteId.length > 128 ||
      typeof weekStart !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(weekStart)) return null
  const date = new Date(`${weekStart}T00:00:00Z`)
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== weekStart ||
      date.getUTCDay() !== 1) return null
  try {
    return `entropi2:checkin:v1:${encodeURIComponent(athleteId)}:${weekStart}`
  } catch {
    return null
  }
}

function isDraftKey(key) {
  if (typeof key !== 'string') return false
  const match = /^entropi2:checkin:v1:([^:]+):(\d{4}-\d{2}-\d{2})$/.exec(key)
  try {
    return !!match && draftKey(decodeURIComponent(match[1]), match[2]) === key
  } catch {
    return false
  }
}

export function validDraft(draft) {
  if (!draft || typeof draft !== 'object' || Array.isArray(draft) ||
      typeof draft.comment !== 'string' || draft.comment.length > COMMENT_LIMIT) return false
  const extra = name => draft[name] === undefined ? '' : draft[name]
  if (typeof extra('painWhere') !== 'string' || extra('painWhere').length > PAIN_WHERE_LIMIT) return false
  if (typeof extra('weight') !== 'string' || weightError(extra('weight')) !== null) return false
  if (typeof extra('weightDay') !== 'string' || (extra('weightDay') !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(extra('weightDay')))) return false
  return Object.entries(ranges).every(([name, [min, max, step]]) => {
    const value = draft[name]
    if (value === '') return true
    if (typeof value !== 'string' || !/^\d+(\.\d+)?$/.test(value)) return false
    const number = Number(value)
    return Number.isFinite(number) && number >= min && number <= max && Number.isInteger(number / step)
  })
}

// The getter is deliberately inside each try/catch: accessing localStorage itself
// can throw. Tests provide an in-memory storage object; no browser is needed.
const storageFor = supplied => supplied === undefined ? globalThis.localStorage : supplied

export function loadDraft(key, supplied) {
  if (!isDraftKey(key)) return { draft: emptyDraft(), status: 'unavailable' }
  try {
    const raw = storageFor(supplied).getItem(key)
    if (raw === null) return { draft: emptyDraft(), status: 'empty' }
    if (typeof raw !== 'string' || raw.length > 20000) throw new Error('Invalid draft')
    const value = JSON.parse(raw)
    // Ordre 4156: en kladde fra før smertested og vægt mangler felterne; de læses som tomme.
    const draft = value?.draft && typeof value.draft === 'object' ? { ...emptyDraft(), ...value.draft } : value?.draft
    if (value?.version !== 1 || !validDraft(draft)) throw new Error('Invalid draft')
    return { draft: Object.fromEntries(FIELDS.map(field => [field, draft[field]])), status: 'saved' }
  } catch {
    return { draft: emptyDraft(), status: 'unavailable' }
  }
}

export function saveDraft(key, draft, supplied) {
  if (!isDraftKey(key) || !validDraft(draft)) return false
  try {
    const clean = Object.fromEntries(FIELDS.map(field => [field, draft[field] ?? '']))
    storageFor(supplied).setItem(key, JSON.stringify({ version: 1, draft: clean }))
    return true
  } catch {
    return false
  }
}

export function clearDraft(key, supplied) {
  if (!isDraftKey(key)) return false
  try {
    storageFor(supplied).removeItem(key)
    return true
  } catch {
    return false
  }
}
