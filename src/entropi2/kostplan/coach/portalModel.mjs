import { createCoachPlan } from './controller.mjs'
import { NAMESPACE, identifier, day, normalizePlan, targets, number } from './model.mjs'
import { FOODS } from '../foedevarer/index.mjs'
import { profileCalculation, validProfileCalculation } from './gramPlan.mjs'
import { kostMaalModel, proteinSuggestion } from '../../kostMaal/model.mjs'

export const DRAFT_MESSAGE = 'Lokal kladde gemt.'
const SCHEMA = 'entropi2:kostplan:coach:device-draft:v1'
export const draftKey = (coachId, athleteId, date) => `${SCHEMA}:${[coachId, athleteId, date].map(encodeURIComponent).join(':')}`

// Shared strict parser: inspection and restoration must accept identical payloads.
function parsePortalDraft(raw, { coachId, athleteId, date }) {
  if (raw.length > 250000) throw Error('Oversized draft')
  const stored = JSON.parse(raw)
  const plan = normalizePlan(stored.plan, athleteId)
  const savedCalculation = stored.calculation
  if (savedCalculation !== undefined && !validProfileCalculation(savedCalculation, date))
    throw Error('Invalid calculation')
  if (stored.manualImport !== undefined && typeof stored.manualImport !== 'boolean') throw Error('Invalid manual draft')
  if (stored.activationPending !== undefined && typeof stored.activationPending !== 'boolean') throw Error('Invalid activation reservation')
  if (!Number.isSafeInteger(stored.sequence) || stored.sequence < 1 || stored.schema !== SCHEMA || stored.coachId !== coachId || stored.date !== date
    || !plan || plan.date !== date || plan.status !== 'draft'
    || stored.form?.goal !== plan.goal || stored.form?.intensity !== plan.intensity
    || !Number.isSafeInteger(stored.clientVersion) || stored.clientVersion < 0
    || JSON.stringify(targets(stored.form ?? {}, savedCalculation)) !== JSON.stringify(plan.targets)) throw Error('Invalid draft')
  return { plan, form: stored.form, clientVersion: stored.clientVersion, calculation: savedCalculation,
    activationPending: stored.activationPending === true, manualImport: stored.manualImport === true,
    // 4439: coachens retter i kladden; controlleren tjekker dem mod kataloget og dropper dem, hvis de er ugyldige.
    retter: { valg: stored.plan?.valg, fravalgt: stored.plan?.fravalgt } }
}

// Read only one existing scoped key. No controller, catalogue load or writes.
// Expose display facts only; a local reservation is never evidence of activation.
export function inspectPortalDraft(options = {}) {
  if (options.enabled !== true) return null
  const { coachId, athleteId, date } = options
  if (!identifier(coachId) || !identifier(athleteId) || !day(date)) return null
  try {
    const raw = (options.storage ?? (() => globalThis.localStorage))().getItem(draftKey(coachId, athleteId, date))
    if (raw === null) return { state: 'missing' }
    const draft = parsePortalDraft(raw, { coachId, athleteId, date })
    return { state: draft.activationPending ? 'pending' : 'present', mealCount: draft.plan.meals.length,
      mealNames: draft.plan.meals.map(meal => meal.name) }
  } catch {
    return { state: 'unreadable' }
  }
}

// No client or table adapter. The only write is one namespaced localStorage key,
// after an explicit coach action. The existing session is an isolation key, not auth.
// 3098: manual targets start from the athlete's own weight (7-day average, latest
// weigh-in, then profile) so the coach only corrects. Same fields and meaning as
// typed values; a coach-set protein target wins. Nothing is derived without weight.
export function weightTargetSuggestion({ athlete, weightLogs, date } = {}) {
  const model = kostMaalModel({ athlete, weightLogs, today: date })
  const weight = model.average ?? model.latest?.weight ?? model.bodyweight
  if (!(weight >= 25 && weight <= 350)) return null
  const round = (value, step) => Math.round(value / step) * step
  const kg = Math.round(weight * 10) / 10
  const protein = number(athlete?.protein_target) ?? proteinSuggestion({ average: kg })?.midpoint
  const suggestion = { weight: kg, maintenanceKcal: round(kg * 30, 10), protein, fat: round(kg * 0.8, 5),
    proteinFromTarget: number(athlete?.protein_target) !== null }
  return targets({ goal: 'maintain', intensity: 10, ...suggestion }) ? suggestion : null
}

export function openPortalPlan(options = {}) {
  if (options.enabled !== true) return null
  const { coachId, athlete, date } = options
  if (!identifier(coachId) || !identifier(athlete?.id) || !day(date)) throw TypeError('Vælg coach, atlet og dato.')
  const key = draftKey(coachId, athlete.id, date)
  const calculation = profileCalculation(athlete, date) ?? undefined
  const suggestion = calculation === undefined ? weightTargetSuggestion({ athlete, weightLogs: options.weightLogs, date }) : null
  const storage = options.storage ?? (() => globalThis.localStorage)
  let expected = null, restoreDraft = null, loadError = null
  try {
    expected = storage().getItem(key)
    if (expected !== null) {
      restoreDraft = parsePortalDraft(expected, { coachId, athleteId: athlete.id, date })
    }
  } catch {
    loadError = 'Den lokale kladde kunne ikke læses. Genåbn kostfanen, når enhedens lagring er tilgængelig.'
  }
  let controller
  controller = createCoachPlan({ enabled: true, coachId, localDraftOnly: true, gramGenerator: calculation !== undefined, today: options.today,
    athlete: { id: athlete.id, bodyweight: athlete.bodyweight }, date, oensker: options.oensker,
    goal: athlete.goal, catalog: options.catalog ?? FOODS, template: options.template ?? restoreDraft?.plan.meals.map(meal => ({
      id: meal.id, name: meal.name, items: meal.items.map(item => ({ foodId: item.food.id, grams: item.grams,
        minGrams: item.minGrams, maxGrams: item.maxGrams })),
    })) ?? [], restoreDraft, restoreActivationPending: restoreDraft?.activationPending,
    // Presentation validity is independent of the immutable reserved operation.
    restoreBasisCurrent: !restoreDraft || JSON.stringify(restoreDraft.calculation) === JSON.stringify(calculation),
    markActivationPending: pending => {
      if (loadError || expected === null) throw Error('No saved draft')
      const store = storage()
      if (store.getItem(key) !== expected) throw Error('Draft changed in another tab')
      const payload = JSON.stringify({ ...JSON.parse(expected), activationPending: pending })
      if (payload.length > 250000) throw Error('Oversized draft')
      store.setItem(key, payload)
      if (store.getItem(key) !== payload) throw Error('Unconfirmed local reservation')
      expected = payload
    },
    // Blank maintenance uses the calculation's disclosed weight estimate only
    // for a known adult profile. No kcal-target inversion or invented history.
    basis: suggestion ? { athleteId: athlete.id, date, calculation, maintenanceKcal: suggestion.maintenanceKcal,
      protein: suggestion.protein, fat: suggestion.fat } : { athleteId: athlete.id, date, protein: number(athlete.protein_target) ?? '', calculation },
    saveDraft: async request => {
      if (loadError) throw Error('Unreadable draft')
      const store = storage()
      if (store.getItem(key) !== expected) throw Error('Draft changed in another tab')
      const planId = request.planId ?? 'device-draft'
      const previous = expected === null ? 0 : JSON.parse(expected).sequence
      if (!Number.isSafeInteger(previous) || previous < 0 || previous >= Number.MAX_SAFE_INTEGER) throw Error('Invalid revision')
      const sequence = previous + 1, revision = `device-${sequence}`
      const plan = { ...request.plan, id: planId, revision, status: 'draft' }
      const payload = JSON.stringify({ schema: SCHEMA, coachId, date, sequence,
        clientVersion: request.clientVersion, ...(controller.snapshot().manualImport ? { manualImport: true } : {}), plan, form: controller.snapshot().form, calculation })
      if (payload.length > 250000) throw Error('Oversized draft')
      store.setItem(key, payload)
      if (store.getItem(key) !== payload) throw Error('Unconfirmed local write')
      expected = payload
      return { ok: true, namespace: NAMESPACE, athleteId: athlete.id, date,
        planId, revision, clientVersion: request.clientVersion, status: 'draft' }
    },
  })
  return { controller, loadError, restored: Boolean(restoreDraft), suggestion: restoreDraft ? null : suggestion }
}
