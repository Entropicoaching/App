import { profileModel } from '../profile/profileModel.mjs'
import { ugeVaegt, VAEGT_MIN_DAGE } from '../nutrition/ugeVaegt.mjs'
export const DEFAULT_ENABLED = false
const zone = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Copenhagen', year: 'numeric', month: '2-digit', day: '2-digit' })

export function civilDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const time = Date.parse(value + 'T00:00:00Z')
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? value : null
}
export function loggedDay(value) {
  if (civilDay(value)) return value
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value) || !civilDay(value.slice(0, 10))) return null
  if (Number(value.slice(11, 13)) > 23 || Number(value.slice(14, 16)) > 59 || Number(value.slice(17, 19)) > 59) return null
  const time = Date.parse(value)
  return Number.isFinite(time) ? zone.format(new Date(time)) : null
}
export function positive(value) {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : null
  if (typeof value !== 'number' && typeof value !== 'string') return null
  const text = String(value).trim()
  if (!/^\d+(?:[.,]\d+)?$/.test(text)) return null
  const number = Number(text.replace(',', '.'))
  return Number.isFinite(number) && number > 0 ? number : null
}
export const displayNumber = value => value.toLocaleString('da-DK', { maximumFractionDigits: 1 })
// Ordre 2594: atletens mål med samme ord som atleten ser i Profil. Intet mål giver ingen linje.
export function maalLinje(goal) {
  const tekst = profileModel({ goal }).goal
  return tekst ? `Mål: ${tekst}` : null
}
// Ordre 2739: den aktive godkendte plan for i dag er målet, når den findes (samme dagsreferencer som kostlinjen); profilens tal kun uden plan.
export function planMaalIDag(planDays, today) {
  const day = Array.isArray(planDays) ? planDays.find(d => d?.state === 'approved' && d.date === today) : null
  const kcal = positive(day?.targets?.kcal), protein = positive(day?.targets?.protein)
  return kcal === null && protein === null ? null : { kcal: kcal === null ? null : Math.round(kcal), protein: protein === null ? null : Math.round(protein) }
}
// Ordre 2570: atletens vægtklasse mod seneste vejning. Ingen klasse eller vejning giver ingen linje.
export function vaegtklasseLinje(weightClass, latest) {
  const klasse = positive(weightClass), vejet = positive(latest?.weight)
  if (klasse === null || vejet === null) return null
  // Urundet mod grænsen: 83,04 kg mod 83 er over, vist som "under 0,1 kg over".
  const raa = vejet - klasse, diff = Math.round(raa * 10) / 10
  const tekst = Math.abs(raa) < 1e-9 ? 'på klassegrænsen'
    : diff === 0 ? `under 0,1 kg ${raa > 0 ? 'over' : 'under'}`
      : `${displayNumber(Math.abs(diff))} kg ${diff > 0 ? 'over' : 'under'}`
  return `Vægtklasse ${displayNumber(klasse)} kg · ${tekst}`
}
const target = value => { const n = positive(value); return Number.isSafeInteger(n) && n <= 2147483647 ? n : null }

// Derive a transient suggestion from the existing weight basis, without writes.
export function proteinSuggestion({ average, bodyweight } = {}) {
  const weight = positive(average) ?? positive(bodyweight)
  if (weight === null) return null
  const round = value => Math.round(value / 5) * 5
  const min = round(weight * 1.6), max = round(weight * 2.2)
  const midpoint = round(min / 2 + max / 2)
  // Do not offer a draft that the existing integer target contract cannot save.
  if (![min, max, midpoint].every(Number.isSafeInteger) || midpoint < 1 || max > 2147483647) return null
  return { weight, min, max, midpoint }
}

// The adapter supplies already scoped rows; explicit foreign IDs are rejected too.
// One row per Copenhagen calendar day: latest timestamp wins; equal dates use
// the last supplied row (adapter should retain ascending creation order).
export function kostMaalModel({ athlete = {}, weightLogs = [], today } = {}) {
  const kcal = target(athlete?.kcal_target), protein = target(athlete?.protein_target)
  const bodyweight = positive(athlete?.bodyweight)
  const day = civilDay(today)
  const days = new Map()
  if (day && athlete?.id != null) for (const row of Array.isArray(weightLogs) ? weightLogs : []) {
    if (!row || row.athlete_id != null && row.athlete_id !== athlete.id) continue
    const date = loggedDay(row.logged_at), weight = positive(row.weight)
    if (!date || date > day || weight === null) continue
    const stamp = civilDay(row.logged_at) ? Date.parse(date + 'T00:00:00Z') : Date.parse(row.logged_at)
    if (!days.has(date) || stamp >= days.get(date).stamp) days.set(date, { date, weight, stamp })
  }
  const ordered = [...days.values()].sort((a, b) => b.date.localeCompare(a.date))
  // 4279: ugesnit og trend fra den fælles beregning, så coachen ser samme tal og ord som atleten og Hjem.
  const uge = ugeVaegt(ordered, day)
  const average = uge.average, trend = uge.change
  const actions = []
  if (!day) actions.push('Vælg en gyldig dagsdato for vægtgrundlaget.')
  else if (!uge.days) actions.push('Atleten kan logge sin vægt i kg i dag for at få et aktuelt ugegennemsnit.')
  if (day && trend === null) actions.push(`For at se en trend skal atleten logge vægt på mindst ${VAEGT_MIN_DAGE} forskellige dage i hver af to på hinanden følgende 7-dagesperioder.`)
  if (bodyweight === null) actions.push('Angiv atletens kropsvægt i profilen; vejninger logges i vægtloggen.')
  return { day, kcal, protein, bodyweight, latest: ordered[0] ?? null,
    average, days: uge.days, previousDays: uge.previousDays, trend, comparison: uge.comparison, actions }
}

// The existing saveEdit handler stores integer targets. Blank clears to null;
// zero, negative, fractional and malformed targets must never become a goal.
export function validTargetDraft(data = {}) {
  return ['kcal_target', 'protein_target'].every(key => {
    const value = data?.[key]
    if (value == null || typeof value === 'string' && !value.trim()) return true
    const number = positive(value)
    return Number.isSafeInteger(number) && number <= 2147483647
  })
}
