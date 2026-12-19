import { createPlanSnapshot, summarizePlanSnapshot } from './planSnapshot.mjs'
import { supportedFoodSnapshot, supportedPlanSnapshot } from './sqlSnapshot.mjs'
import { retainedNutrition } from './atlet/plannedMicronutrients.mjs'
import { catalogFoods, day, identifier, totals, portionGuidance } from './coach/model.mjs'
import { friFraBasis, skalerMaaltider } from './friPulje.mjs'
import { gaeldende, gaeldendeFoerst } from './gaeldendePlan.mjs'
import { efterUgensSlut } from './atlet/ugeSlut.mjs'
import { medValg } from './atlet/vaelgModel4424.mjs'

// 3941: opskriftens id for måltid nr. mi ligger i versionens calculation_basis.opskrift_ids (samme rækkefølge som meals), ikke på måltidet.
export const opskriftIdFraBasis = (basis, mi) => {
  const value = Array.isArray(basis?.opskrift_ids) ? basis.opskrift_ids[mi] : null
  return typeof value === 'string' && /^[a-z0-9-]{1,80}$/.test(value) ? value : null
}

// 2392: dagsreferencens basemåltider med navn og kcal og protein, som atleten ser dem (skaleret til basen som i dayModel).
// "Fulgt" i friUge sammenligner det loggede med disse tal. Ukendt tal giver null.
function maaltidFelter(snapshot, friPct) {
  const meals = snapshot.meals.map(meal => ({ name: meal.name, foods: meal.portions.map(p => ({ name: p.food.name, grams: p.grams,
    kcal100: p.food.nutrientsPer100g.energyKcal, protein100: p.food.nutrientsPer100g.proteinG })) }))
  const skaleret = skalerMaaltider(meals, friPct).meals
  const sum = (meal, key) => meal.foods.some(f => f[key] === null || f[key] === undefined) ? null : meal.foods.reduce((n, f) => n + f[key] * f.grams / 100, 0)
  return { maaltider: snapshot.meals.map(meal => meal.name), maaltidTal: skaleret.map(meal => ({ kcal: sum(meal, 'kcal100'), protein: sum(meal, 'protein100') })) }
}

const tables = ['kostplan_v1_plans', 'kostplan_v1_versions', 'kostplan_v1_approvals']
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
const missing = error => ['42P01', 'PGRST205'].includes(error?.code)
// Share pending and confirmed schema probes per client in this page session.
// A rejected probe is transient: the next load must be able to try again.
// Cache capabilities only: athlete/date plan data is always read again. Coach
// checks and every activation remain uncached. No storage or session/auth reads.
const athleteAvailability = new WeakMap()
// The first missing table of the latest probe per client (only for messages).
const missingTable = new WeakMap()

// The mounted day owner deliberately creates a fresh read facade on each load.
// Share only simultaneous schema probes across that facade and shopping, before
// client.from creates a transport. Completed probes (including failures) expire;
// the existing adapter cache and freshAvailability/coach checks keep their rules.
const capabilityClients = new WeakMap()
export function sharePlanCapabilityProbes(client) {
  if (typeof client?.from !== 'function') return client
  if (capabilityClients.has(client)) return capabilityClients.get(client)
  const pending = new Map()
  const defer = (open, methods) => {
    let query
    return new Proxy({}, { get(_, key) {
      if (Object.hasOwn(methods, key)) return methods[key]
      query ??= open()
      const value = query[key]
      return typeof value === 'function' ? value.bind(query) : value
    } })
  }
  const from = table => defer(() => client.from(table), {
    select(columns, ...args) {
      const open = () => client.from(table).select(columns, ...args)
      const index = tables.indexOf(table)
      if (index < 0 || args.length || columns !== (index === 2 ? 'version_id' : 'id')) return open()
      return defer(open, { limit(count) {
        if (count !== 0) return open().limit(count)
        if (!pending.has(table)) {
          const probe = Promise.resolve().then(() => open().limit(0))
          pending.set(table, probe)
          const clear = () => { if (pending.get(table) === probe) pending.delete(table) }
          void probe.then(clear, clear)
        }
        return pending.get(table)
      } })
    },
  })
  const shared = new Proxy({}, { get(_, key) {
    if (key === 'from') return from
    const value = Reflect.get(client, key, client)
    return typeof value === 'function' ? value.bind(client) : value
  } })
  capabilityClients.set(client, shared); capabilityClients.set(shared, shared)
  return shared
}
const basis = Object.fromEntries(['weight_trend', 'training_volume', 'training_intensity', 'food_log', 'readiness', 'competition_date'].map(key => [key, null]))
const canonical = value => JSON.stringify(value && typeof value === 'object'
  ? Array.isArray(value) ? value.map(item => JSON.parse(canonical(item)))
    : Object.fromEntries(Object.keys(value).sort().map(key => [key, JSON.parse(canonical(value[key]))])) : value)
const fail = () => { throw Error('Kostplanen kunne ikke bekræftes.') }
const rows = result => {
  if (!result || result.error || !Array.isArray(result.data) || result.data.length >= 501) fail()
  return result.data
}

// Coach-only history on the existing RLS-scoped namespace. Four bounded reads,
// no paging or inferred empty history. Exact counts detect server page truncation.
const historySchema = 'entropi2-kostplan:daily-reference/v1'
const nutrientKeys = [['kcal', 'energyKcal'], ['protein', 'proteinG'], ['carb', 'carbohydrateG'], ['fat', 'fatG']]
const unknownTargets = () => Object.fromEntries(nutrientKeys.map(([key]) => [key, null]))
const historyError = reason => { throw Object.assign(Error('Planhistorikken kunne ikke bekræftes.'), { reason }) }
const localApprovalDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Copenhagen', year: 'numeric', month: '2-digit', day: '2-digit',
})
// Postgres timestamptz preserves microseconds. Date.parse alone would turn two
// distinct same-millisecond corrections into a tie. UUIDs are not time ordering.
const noegle = a => ({ fra: a.v.effective_from, godkendt: a.time.stamp })
function approvalTime(value) {
  const match = typeof value === 'string' && value.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}:\d{2})$/)
  if (!match || !day(match[1])) historyError('invalid-history')
  const ms = Date.parse(`${match[1]}T${match[2]}${match[4]}`)
  if (!Number.isFinite(ms) || !/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(match[2])) historyError('invalid-history')
  const stamp = BigInt(ms) * 1000n + BigInt((match[3] ?? '').padEnd(6, '0'))
  const parts = Object.fromEntries(localApprovalDay.formatToParts(new Date(ms)).map(p => [p.type, p.value]))
  return { stamp, on: `${parts.year}-${parts.month}-${parts.day}` }
}

async function readDailyReferences(client, athleteId, date, options = {}) {
  if (!identifier(options.coachId) || date < '1900-01-07' || date > '9999-12-24') fail()
  const from = new Date(Date.parse(`${date}T00:00:00Z`) - 6 * 86400000).toISOString().slice(0, 10)
  const base = { schema: historySchema, athleteId, date, from, through: date }
  const dates = Array.from({ length: 7 }, (_, i) => new Date(Date.parse(`${from}T00:00:00Z`) + i * 86400000).toISOString().slice(0, 10))
  const unknown = (date, reason, state = 'unknown') => ({ date, state, reason, planId: null, versionId: null, targets: unknownTargets() })
  const checkCurrent = () => { if (options.isCurrent?.() === false) historyError('cancelled') }
  const complete = result => {
    checkCurrent()
    if (missing(result?.error)) historyError('tables-unavailable')
    if (!result || result.error || !Array.isArray(result.data)) historyError('read-error')
    if (!Number.isSafeInteger(result.count) || result.count !== result.data.length || result.count >= 501) historyError('incomplete-read')
    return result.data
  }
  const unique = (items, key) => { if (new Set(items.map(v => v[key])).size !== items.length) historyError('invalid-history') }
  const readPlans = () => client.from(tables[0]).select('id,athlete_id,valid_from,status', { count: 'exact' })
    .eq('athlete_id', athleteId).lte('valid_from', date).limit(501)
  try {
    checkCurrent()
    const plans = complete(await readPlans())
    unique(plans, 'id')
    if (plans.some(p => !uuid(p.id) || p.athlete_id !== athleteId || !day(p.valid_from)
      || p.valid_from > date || !['forslag', 'godkendt', 'arkiveret'].includes(p.status))) historyError('invalid-history')
    if (!plans.length) return { ...base, state: 'ready', reason: null, days: dates.map(d => unknown(d, 'no-approved-version')) }
    const versions = complete(await client.from(tables[1])
      .select('id,plan_id,version_no,effective_from,goal,intensity,meals,calculation_basis', { count: 'exact' })
      .in('plan_id', plans.map(p => p.id)).limit(501))
    unique(versions, 'id')
    if (versions.some(v => !uuid(v.id) || !plans.some(p => p.id === v.plan_id && day(v.effective_from) && v.effective_from >= p.valid_from)
      || !Number.isSafeInteger(v.version_no) || v.version_no < 1)) historyError('invalid-history')
    unique(versions.map(v => ({ key: `${v.plan_id}:${v.version_no}` })), 'key')
    // SQL primary key is version_id: there is no approvals.id column.
    const approvals = complete(await client.from(tables[2])
      .select('version_id,plan_id,athlete_id,approved_at,approval_kind', { count: 'exact' })
      .in('plan_id', plans.map(p => p.id)).eq('athlete_id', athleteId).limit(501))
    unique(approvals, 'version_id')
    const approved = approvals.map(a => {
      const v = versions.find(v => v.id === a.version_id && v.plan_id === a.plan_id)
      const p = plans.find(p => p.id === a.plan_id)
      if (!v || !p || a.athlete_id !== athleteId || !['coach', 'automatic'].includes(a.approval_kind)
        || p.status === 'forslag') historyError('invalid-history')
      const time = approvalTime(a.approved_at)
      const snapshot = createPlanSnapshot(v)
      if (!snapshot.meals.length) historyError('invalid-history')
      const summary = summarizePlanSnapshot(snapshot)
      const targets = Object.fromEntries(nutrientKeys.map(([key, nutrient]) => [key, summary.nutrients[nutrient].value]))
      return { p, v, time, targets }
    })
    if (plans.some(p => p.status === 'godkendt' && !approved.some(a => a.p.id === p.id))) historyError('incomplete-history')
    // Mutable archive status has no historical timestamp. Recheck parents once
    // after reading the append-only rows; never publish a crossed archive read.
    const confirmed = complete(await readPlans())
    const sorted = list => [...list].sort((a, b) => a.id.localeCompare(b.id))
    if (canonical(sorted(plans)) !== canonical(sorted(confirmed))) historyError('changed-during-read')
    const days = dates.map(d => {
      const candidates = approved.filter(a => a.v.effective_from <= d && a.time.on <= d)
      // 4416: samme vælger som alle andre læsere (gaeldendePlan.mjs); inden for samme plan derefter nyeste version.
      candidates.sort((a, b) => gaeldendeFoerst(noegle(a), noegle(b))
        || (a.p.id === b.p.id ? b.v.version_no - a.v.version_no : 0))
      if (!candidates.length) return unknown(d, 'no-approved-version')
      const first = candidates[0]
      if (candidates.some(a => a.p.id !== first.p.id && a.v.effective_from === first.v.effective_from
        && a.time.stamp === first.time.stamp)) return unknown(d, 'approval-order-conflict', 'conflict')
      // An archived candidate cannot be dated or safely removed to revive an
      // older plan. Its affected days stay unknown until a later reference wins.
      if (first.p.status === 'arkiveret') return unknown(d, 'archive-date-unavailable')
      const friPct = friFraBasis(first.v.calculation_basis)
      return { date: d, state: 'approved', reason: null, planId: first.p.id, versionId: first.v.id, targets: first.targets,
        goal: first.v.goal, intensity: first.v.intensity,
        ...(friPct > 0 ? { friPct, ...maaltidFelter(createPlanSnapshot(first.v), friPct) } : {}) }
    })
    return { ...base, state: 'ready', reason: null, days }
  } catch (error) {
    return { ...base, state: 'unavailable', reason: error?.reason ?? 'read-error',
      days: dates.map(d => unknown(d, error?.reason ?? 'read-error')) }
  }
}

// Pure projection to the existing immutable SQL snapshot contract. No invented
// calculation evidence: this flow is an explicit manual coach activation.
function activationFood(food) {
  if (food.per100g && Object.keys(food.per100g).some(key => !['kcal', 'protein', 'carb', 'fat'].includes(key))) fail()
  if (food.nutrition != null) {
    if (Object.keys(food).some(key => !['id', 'name', 'per100g', 'nutrition'].includes(key))) fail()
    return supportedFoodSnapshot(food.nutrition)
  }
  if (food.nutrientsPer100g != null) {
    // per100g is the coach model's known macro envelope, not snapshot content.
    const snapshot = { ...food }
    delete snapshot.per100g
    return supportedFoodSnapshot(snapshot)
  }
  if (Object.keys(food).some(key => !['id', 'name', 'per100g', 'kcal100', 'protein100', 'carb100', 'fat100'].includes(key))) fail()
  return supportedFoodSnapshot(catalogFoods([food])?.[0]?.nutrition)
}

// 4430: coachens 2 til 3 retter pr. måltid som rækker til kost_valg_v1_alternativer. Ret 0 er versionens måltid.
// dagtype er ugedagen (mandag 0), så atleten vælger hver sendt dag for sig. Kun måltider med mindst 2 retter.
const ALTERNATIVER = 'kost_valg_v1_alternativer'
export function alternativRaekker(plan, versionId) {
  if (!Array.isArray(plan?.alternativer) || plan.alternativer.length !== plan.meals?.length || plan.meals.length > 8) return []
  const dagtype = (new Date(plan.date + 'T12:00:00Z').getUTCDay() + 6) % 7
  return plan.alternativer.flatMap((retter, j) => Array.isArray(retter) && retter.length >= 2
    ? retter.slice(0, 3).map((meal, k) => ({ version_id: versionId, dagtype, maaltid_nr: j, alternativ_nr: k,
      meal: activationSnapshot({ ...plan, meals: [k === 0 ? plan.meals[j] : meal] }).meals[0] }))
    : [])
}
// Uden tabellen (prod før migrationen) eller ved fejl sendes dagen som i dag med første ret; afsendelsen fejler aldrig af valget.
// En genprøvet afsendelse skriver ikke retterne igen.
async function gemAlternativer(client, plan, versionId) {
  let raekker
  try { raekker = alternativRaekker(plan, versionId) } catch { return 'fejl' }
  return skrivAlternativer(client, versionId, raekker)
}
// 4444: samme skrivning for ugen fra Claude (claudeValg4444.mjs). raekker har version_id = versionId.
export async function skrivAlternativer(client, versionId, raekker) {
  if (!raekker?.length) return null
  try {
    const fundet = await client.from(ALTERNATIVER).select('alternativ_nr').eq('version_id', versionId).limit(30)
    if (missing(fundet?.error)) return 'uden-tabel'
    if (fundet?.error || !Array.isArray(fundet?.data)) return 'fejl'
    if (fundet.data.length) return 'gemt'
    const svar = await client.from(ALTERNATIVER).insert(raekker)
    if (missing(svar?.error)) return 'uden-tabel'
    return svar?.error ? 'fejl' : 'gemt'
  } catch { return 'fejl' }
}

export function activationSnapshot(plan) {
  if (!identifier(plan?.athleteId) || !day(plan.date) || !totals(plan.meals)) fail()
  return supportedPlanSnapshot({ goal: plan.goal === 'maintain' ? 'vedligehold' : plan.goal,
    intensity: plan.intensity / 100,
    portion_guidance: portionGuidance(plan.portionGuidance),
    meals: plan.meals.map(meal => ({ name: meal.name, portions: meal.items.map(item => ({
      grams: Number(String(item.grams).replace(',', '.')),
      // Validate the retained raw snapshot before catalogue normalization can
      // drop unknown keys. Legacy macro-only coach foods keep their old bridge.
      food: activationFood(item.food),
    })) })) })
}

// Only the caller's authenticated client is used. No auth/session/environment,
// migration, RPC, writes to existing tables, or activity merely from construction.
export function createPlanAdapter(options = {}) {
  if (options.enabled !== true) return null
  const { client, athleteId, date } = options
  if (!identifier(athleteId) || !day(date) || typeof client?.from !== 'function') fail()
  let pending = null
  async function available() {
    // Probes run together, but are judged in table order: a missing earlier table decides
    // before a later probe's rejection is looked at (as when they ran one by one).
    const settled = await Promise.allSettled(tables.map((table, index) => client.from(table).select(index === 2 ? 'version_id' : 'id').limit(0)))
    for (const [index, table] of tables.entries()) {
      if (settled[index].status === 'rejected') throw settled[index].reason
      const result = settled[index].value
      if (missing(result?.error)) { missingTable.set(client, table); return false }
      rows(result)
    }
    missingTable.delete(client)
    return true
  }
  const requireTables = async () => { if (!await available()) throw Error('Kostplanens tabeller er ikke tilgængelige.') }
  const byId = async (table, id, key = 'id') => {
    const found = rows(await client.from(table).select('*').eq(key, id).limit(2))
    if (found.length > 1) fail()
    return found[0] ?? null
  }
  async function ensure(table, payload) {
    const existing = await byId(table, payload.id)
    if (existing) {
      for (const [key, value] of Object.entries(payload)) {
        if (canonical(existing[key]) !== canonical(value)) fail()
      }
      return existing
    }
    const inserted = rows(await client.from(table).insert(payload).select('*'))
    if (inserted.length !== 1 || inserted[0].id !== payload.id) fail()
    for (const [key, value] of Object.entries(payload)) {
      if (canonical(inserted[0][key]) !== canonical(value)) fail()
    }
    return inserted[0]
  }
  return Object.freeze({
    available,
    loadDailyReferences: options => readDailyReferences(client, athleteId, date, options),
    async activate(plan) {
      if (plan?.athleteId !== athleteId || plan.date !== date) fail()
      const snapshot = activationSnapshot(plan)
      const fingerprint = JSON.stringify(snapshot)
      // Retain operation IDs after an uncertain response. Reconcile immutable
      // rows before retrying; never blindly duplicate an approval after timeout.
      if (pending && pending.fingerprint !== fingerprint) throw Error('Genprøv den uafklarede aktivering før en ny plan.')
      await requireTables()
      if (!pending) {
        const id = () => { const value = globalThis.crypto.randomUUID(); if (!uuid(value)) fail(); return value }
        pending = { fingerprint, planId: id(), versionId: id() }
      }
      const operation = pending
      await ensure(tables[0], { id: operation.planId, athlete_id: athleteId, valid_from: date })
      await ensure(tables[1], { id: operation.versionId, plan_id: operation.planId,
        version_no: 1, effective_from: date, basis_as_of: date, calculation_basis: basis,
        rationale: 'Coachen har gennemgået og aktiveret den lokale dagsplan.', ...snapshot })
      // 4430: retterne skrives, mens planen er et forslag (RLS i 20261218220000_kost_valg_4423.sql), før godkendelsen.
      const valg = await gemAlternativer(client, plan, operation.versionId)
      let approval = await byId(tables[2], operation.versionId, 'version_id')
      if (!approval) {
        const inserted = rows(await client.from(tables[2]).insert({ version_id: operation.versionId, approval_kind: 'coach' }).select('*'))
        if (inserted.length !== 1) fail()
        approval = inserted[0]
      }
      if (approval.version_id !== operation.versionId || approval.approval_kind !== 'coach') fail()
      if (approval.athlete_id !== athleteId || approval.plan_id !== operation.planId || !Number.isFinite(Date.parse(approval.approved_at))) fail()
      const parent = await byId(tables[0], operation.planId)
      if (parent?.athlete_id !== athleteId || parent.status !== 'godkendt') fail()
      pending = null
      return { ok: true, athleteId, date, planId: operation.planId, versionId: operation.versionId, ...(valg ? { valg } : {}) }
    },
    async loadActive({ freshAvailability = false, requireAvailable = false } = {}) {
      if (freshAvailability || !athleteAvailability.has(client)) {
        const probe = available().catch(error => {
          if (athleteAvailability.get(client) === probe) athleteAvailability.delete(client)
          throw error
        })
        athleteAvailability.set(client, probe)
      }
      if (!await athleteAvailability.get(client)) {
        if (requireAvailable) throw Object.assign(Error('Kostplanens tabeller er ikke tilgængelige.'), { code: 'KOSTPLAN_UNAVAILABLE', table: missingTable.get(client) ?? null })
        return null
      }
      const readPlans = () => client.from(tables[0]).select('id,athlete_id,valid_from,status')
        .eq('athlete_id', athleteId).eq('status', 'godkendt').lte('valid_from', date).limit(501)
      const unique = (items, key) => { if (new Set(items.map(item => item[key])).size !== items.length) fail() }
      const plans = rows(await readPlans())
      unique(plans, 'id')
      if (plans.some(p => p.athlete_id !== athleteId || p.status !== 'godkendt' || !day(p.valid_from) || p.valid_from > date || !uuid(p.id))) fail()
      if (!plans.length) return null
      // 4426: efter en sendt uges slut har dagen ingen plan (Hjem og Kost i dag), til næste uge er sendt (ugeSlut.mjs).
      if (efterUgensSlut(plans.map(p => p.valid_from), date)) return null
      const versions = rows(await client.from(tables[1]).select('id,plan_id,version_no,effective_from,goal,intensity,meals,portion_guidance,calculation_basis')
        .in('plan_id', plans.map(p => p.id)).lte('effective_from', date).limit(501))
      unique(versions, 'id')
      unique(versions.map(v => ({ key: `${v.plan_id}:${v.version_no}` })), 'key')
      if (versions.some(v => !plans.some(p => p.id === v.plan_id && v.effective_from >= p.valid_from)
        || !uuid(v.id) || !day(v.effective_from) || v.effective_from > date
        || !Number.isSafeInteger(v.version_no) || v.version_no < 1)) fail()
      if (!versions.length) return null
      // The existing approval ledger is keyed by version_id, with no id column.
      const approvals = rows(await client.from(tables[2]).select('version_id,plan_id,athlete_id,approved_at,approval_kind')
        .in('version_id', versions.map(v => v.id)).eq('athlete_id', athleteId).limit(501))
      unique(approvals, 'version_id')
      if (approvals.some(a => a.athlete_id !== athleteId || !['coach', 'automatic'].includes(a.approval_kind)
        || !versions.some(v => v.id === a.version_id && v.plan_id === a.plan_id))) fail()
      const approved = approvals.map(a => ({ v: versions.find(v => v.id === a.version_id), time: approvalTime(a.approved_at) }))
        .filter(a => a.time.on <= date)
      // Do not publish a plan whose mutable parent changed during the read.
      const confirmed = rows(await readPlans())
      const sorted = list => [...list].sort((a, b) => a.id.localeCompare(b.id))
      if (canonical(sorted(plans)) !== canonical(sorted(confirmed))) fail()
      // Resolve corrections by actual server time, including microseconds.
      // Equal effective dates and times are ambiguous; UUID/row order is no clock.
      // 4416: én gældende plan pr. dag, samme vælger som alle andre læsere (gaeldendePlan.mjs).
      const { valgt, tvetydig } = gaeldende(approved, noegle)
      if (!valgt) return null
      if (tvetydig) fail()
      // 4424: atletens valgte retter (kost_valg_v1_valg) erstatter dagens måltider; uden valg eller tabel er dagen uændret.
      const v = await medValg(client, valgt.v), snapshot = createPlanSnapshot(v)
      // Forward only the selected immutable version's exact bounded plain text.
      const portionGuidance = v.portion_guidance ?? null
      if (portionGuidance !== null && (typeof portionGuidance !== 'string'
        || !portionGuidance.trim() || Array.from(portionGuidance).length > 4000)) fail()
      if (!snapshot.meals.length) fail()
      const summary = summarizePlanSnapshot(snapshot)
      const friPct = friFraBasis(v.calculation_basis)
      return { id: v.plan_id, revision: v.id, athlete_id: athleteId, date, active: true, portionGuidance,
        ...(friPct > 0 ? { friPct } : {}),
        targets: Object.fromEntries([['kcal', 'energyKcal'], ['protein', 'proteinG'], ['carb', 'carbohydrateG'], ['fat', 'fatG']]
          .map(([key, nutrient]) => [key, summary.nutrients[nutrient].value])),
        meals: snapshot.meals.map((meal, mi) => ({ id: `${v.id}:meal:${mi}`, name: meal.name,
          ...(opskriftIdFraBasis(v.calculation_basis, mi) ? { opskrift_id: opskriftIdFraBasis(v.calculation_basis, mi) } : {}),
          foods: meal.portions.map((portion, fi) => ({ id: `${v.id}:meal:${mi}:food:${fi}`,
            name: portion.food.name, grams: portion.grams,
            ...retainedNutrition(v.meals[mi].portions[fi].food),
            ...Object.fromEntries([['kcal100', 'energyKcal'], ['protein100', 'proteinG'], ['carb100', 'carbohydrateG'], ['fat100', 'fatG']]
              .map(([key, nutrient]) => [key, portion.food.nutrientsPer100g[nutrient]])) })) })) }
    },
  })
}
