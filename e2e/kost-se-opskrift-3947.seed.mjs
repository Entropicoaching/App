// 3947: seed til "Se opskrift" ved 390 px. Syntetisk "Atlet W". En sendt uge fra i dag minus 2 (Uge og indkøb)
// og en kommende uge fra i dag plus 3 (kommende plan). Måltid 0 og 1 har opskrift_ids i calculation_basis, måltid 2 har ingen.
import { buildSeed, ATHLETE_ID } from './fixtures.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'

export const OPSKRIFT_A = 'hh-havregroed-skyr'
export const OPSKRIFT_B = 'hh-rugbroed-tun-aeg'
const uuid = n => `39470000-0000-4000-8000-${String(n).padStart(12, '0')}`
const plus = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const food = (id, name) => ({ id, name, preparation: 'syntetisk', basisGrams: 100,
  nutrientsPer100g: { energyKcal: 150, proteinG: 10, carbohydrateG: 15, fatG: 4 },
  source: { citation: 'syntetisk fixture', verification: 'syntetisk' } })
// Gram afviger bevidst fra opskriftens grundportion (havregryn 80 g, skyr 200 g).
export const GRAM = { morgen: [['Havregryn', 93], ['Skyr naturel', 215]], frokost: [['Rugbrød', 160], ['Tun i vand', 110]], snack: [['Æble', 150]] }
const snapshot = () => createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: [
  { name: 'Morgenmad', portions: GRAM.morgen.map(([n, g], i) => ({ grams: g, food: food(`syn:m${i}`, n) })) },
  { name: 'Frokost', portions: GRAM.frokost.map(([n, g], i) => ({ grams: g, food: food(`syn:f${i}`, n) })) },
  { name: 'Mellemmåltid', portions: GRAM.snack.map(([n, g], i) => ({ grams: g, food: food(`syn:s${i}`, n) })) }] })

export function seed(now = new Date()) {
  const s = buildSeed({ now })
  const t = s.tables
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(now)
  for (const a of t.athletes ?? []) if (a.id === ATHLETE_ID) Object.assign(a, { name: 'Atlet W', kcal_target: a.kcal_target ?? 2600, protein_target: a.protein_target ?? 160 })
  for (const name of ['weight_logs', 'meal_logs', 'kostplan_v1_plans', 'kostplan_v1_versions', 'kostplan_v1_approvals', 'kostplan_v1_seen']) t[name] = t[name] ?? []
  const sendt = plus(today, -3) + 'T10:00:00.000001Z'
  // [startdag, antal dage]: dagens uge dækker i dag; den kommende starter om tre dage.
  const uger = [[-2, 3], [3, 7]]
  let n = 1
  for (const [start, dage] of uger) {
    for (let i = 0; i < dage; i++) {
      const plan = { id: uuid(n), athlete_id: ATHLETE_ID, valid_from: plus(today, start + i), status: 'godkendt' }
      const version = uuid(100 + n)
      t.kostplan_v1_plans.push(plan)
      t.kostplan_v1_versions.push({ id: version, plan_id: plan.id, version_no: 1, effective_from: plan.valid_from, portion_guidance: null,
        basis_as_of: plus(today, -4), rationale: 'Syntetisk uge til 3947', calculation_basis: { opskrift_ids: [OPSKRIFT_A, OPSKRIFT_B, null] },
        ...structuredClone(snapshot()) })
      t.kostplan_v1_approvals.push({ version_id: version, plan_id: plan.id, athlete_id: ATHLETE_ID, approved_at: sendt, approval_kind: 'coach' })
      n++
    }
  }
  return { ...s, today, kommendeStart: plus(today, 3) }
}
