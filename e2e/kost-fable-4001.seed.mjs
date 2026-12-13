// 4001: seed med skillens egen uge (skillKaede3948.fixture-a.json, opdigtet testperson) lagt i mocken
// som godkendte dagsplaner med opskrift_ids i calculation_basis, præcis som send-a.sql skriver dem.
// startOffset: hvor mange dage fra i dag ugens første dag ligger (0 = i dag, 1 = i morgen, -1 = i går).
import { readFileSync } from 'node:fs'
import { buildSeed, ATHLETE_ID } from './fixtures.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'
import { FOODS } from '../src/entropi2/kostplan/foedevarer/index.mjs'

const UGE = JSON.parse(readFileSync(new URL('../src/entropi2/kostplan/skillKaede3948.fixture-a.json', import.meta.url), 'utf8'))
const foods = new Map(FOODS.map(f => [f.id, f]))
const uuid = n => `40010000-0000-4000-8000-${String(n).padStart(12, '0')}`
export const plus = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
export const dagsdato = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(now)

export function dagSnapshot(day) {
  return createPlanSnapshot({ goal: UGE.goal, intensity: UGE.intensity, meals: day.meals.map(m => ({ name: m.name,
    portions: m.portions.map(p => {
      const food = foods.get(p.foodId)
      if (!food) throw new Error('ukendt fødevare i fixture: ' + p.foodId)
      return { grams: p.grams, food }
    }) })) })
}

export function seed({ now = new Date(), startOffset = -1, sendtFor = 1 } = {}) {
  const s = buildSeed({ now })
  const t = s.tables
  const today = dagsdato(now)
  for (const a of t.athletes ?? []) if (a.id === ATHLETE_ID) Object.assign(a, { name: 'Atlet W', kcal_target: UGE.targets.kcal, protein_target: UGE.targets.protein })
  for (const name of ['weight_logs', 'meal_logs', 'kostplan_v1_plans', 'kostplan_v1_versions', 'kostplan_v1_approvals', 'kostplan_v1_seen']) t[name] = t[name] ?? []
  const start = plus(today, startOffset)
  const sendt = plus(start, -sendtFor) + 'T18:00:00.000001Z'
  const dage = UGE.days.map((day, i) => ({ ...day, date: plus(start, i) }))
  dage.forEach((day, i) => {
    const plan = { id: uuid(i + 1), athlete_id: ATHLETE_ID, valid_from: day.date, status: 'godkendt' }
    const version = uuid(100 + i + 1)
    t.kostplan_v1_plans.push(plan)
    t.kostplan_v1_versions.push({ id: version, plan_id: plan.id, version_no: 1, effective_from: day.date, portion_guidance: null,
      basis_as_of: UGE.basisAsOf, rationale: UGE.rationale, goal: UGE.goal, intensity: UGE.intensity,
      calculation_basis: { opskrift_ids: day.meals.map(m => m.opskrift_id ?? null) },
      ...structuredClone(dagSnapshot(day)) })
    t.kostplan_v1_approvals.push({ version_id: version, plan_id: plan.id, athlete_id: ATHLETE_ID, approved_at: sendt, approval_kind: 'coach' })
  })
  return { ...s, today, start, dage, uge: UGE }
}
