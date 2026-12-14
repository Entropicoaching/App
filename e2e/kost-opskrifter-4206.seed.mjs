// 4206: seed til "rigtige opskrifter" ved 390 px. Syntetisk "Atlet W". Måltiderne er sat, som coachens
// "Hurtigt opskriftsvalg" sætter dem: opskriftens fødevarer i skaleret gram og intet opskrift_id i planen.
import { buildSeed, ATHLETE_ID } from './fixtures.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'

const uuid = n => `42060000-0000-4000-8000-${String(n).padStart(12, '0')}`
const plus = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const food = (id, name) => ({ id, name, preparation: 'syntetisk', basisGrams: 100,
  nutrientsPer100g: { energyKcal: 150, proteinG: 10, carbohydrateG: 15, fatG: 4 },
  source: { citation: 'syntetisk fixture', verification: 'syntetisk' } })
// Opskrifterne skyr-havre-baer og tofu-ris (coachens liste), skaleret; Mellemmåltid er en løs vare uden opskrift.
export const GRAM = {
  morgen: [['Skyr naturel', 300], ['Havregryn', 72], ['Blåbær', 120]],
  aften: [['Tofu fast', 280], ['Ris kogt', 280], ['Ærter frosne', 168], ['Soja sauce', 17], ['Rapsolie', 6]],
  snack: [['Æble', 150]],
}
const snapshot = () => createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: [
  { name: 'Morgenmad', portions: GRAM.morgen.map(([n, g], i) => ({ grams: g, food: food(`syn:m${i}`, n) })) },
  { name: 'Aftensmad', portions: GRAM.aften.map(([n, g], i) => ({ grams: g, food: food(`syn:a${i}`, n) })) },
  { name: 'Mellemmåltid', portions: GRAM.snack.map(([n, g], i) => ({ grams: g, food: food(`syn:s${i}`, n) })) }] })

export function seed(now = new Date()) {
  const s = buildSeed({ now })
  const t = s.tables
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(now)
  for (const a of t.athletes ?? []) if (a.id === ATHLETE_ID) Object.assign(a, { name: 'Atlet W', kcal_target: a.kcal_target ?? 2600, protein_target: a.protein_target ?? 160 })
  for (const name of ['weight_logs', 'meal_logs', 'kostplan_v1_plans', 'kostplan_v1_versions', 'kostplan_v1_approvals', 'kostplan_v1_seen']) t[name] = t[name] ?? []
  const sendt = plus(today, -3) + 'T10:00:00.000001Z'
  for (let i = 0; i < 5; i++) {
    const plan = { id: uuid(i + 1), athlete_id: ATHLETE_ID, valid_from: plus(today, i - 2), status: 'godkendt' }
    const version = uuid(100 + i)
    t.kostplan_v1_plans.push(plan)
    t.kostplan_v1_versions.push({ id: version, plan_id: plan.id, version_no: 1, effective_from: plan.valid_from, portion_guidance: null,
      basis_as_of: plus(today, -4), rationale: 'Syntetisk uge til 4206', calculation_basis: {}, ...structuredClone(snapshot()) })
    t.kostplan_v1_approvals.push({ version_id: version, plan_id: plan.id, athlete_id: ATHLETE_ID, approved_at: sendt, approval_kind: 'coach' })
  }
  return { ...s, today }
}
