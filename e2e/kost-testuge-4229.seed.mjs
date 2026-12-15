// 4229: seed til testugen mandag til søndag. Syntetisk "Atlet W" med en godkendt kostplan for hver af ugens 7 dage
// (samme måltider som 3947: måltid 0 og 1 har opskrift, måltid 2 ingen). Ingen vejninger og ingen måltidslog på forhånd.
import { buildSeed, ATHLETE_ID } from './fixtures.mjs'
import { fridaFood } from './frida-foedevare-4222.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'
import { OPSKRIFT_A, OPSKRIFT_B, GRAM } from './kost-se-opskrift-3947.seed.mjs'

const uuid = n => `42290000-0000-4000-8000-${String(n).padStart(12, '0')}`
export const plus = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const snapshot = () => createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: [
  { name: 'Morgenmad', portions: GRAM.morgen.map(([n, g], i) => ({ grams: g, food: fridaFood(`syn:m${i}`, n) })) },
  { name: 'Frokost', portions: GRAM.frokost.map(([n, g], i) => ({ grams: g, food: fridaFood(`syn:f${i}`, n) })) },
  { name: 'Mellemmåltid', portions: GRAM.snack.map(([n, g], i) => ({ grams: g, food: fridaFood(`syn:s${i}`, n) })) }] })

// mandag: 'ÅÅÅÅ-MM-DD' for ugens mandag. now: tidspunktet seed bygges ud fra (mandag middag).
// Lægger en sendt uge (7 godkendte dage fra mandag) i tabellerne. nr skiller uuid'erne ad pr. uge.
export function sendUge(t, mandag, nr = 0) {
  const sendt = plus(mandag, -2) + 'T10:00:00.000001Z'
  for (let i = 0; i < 7; i++) {
    const plan = { id: uuid(nr * 10 + i + 1), athlete_id: ATHLETE_ID, valid_from: plus(mandag, i), status: 'godkendt' }
    const version = uuid(100 + nr * 10 + i)
    t.kostplan_v1_plans.push(plan)
    t.kostplan_v1_versions.push({ id: version, plan_id: plan.id, version_no: 1, effective_from: plan.valid_from, portion_guidance: null,
      basis_as_of: plus(mandag, -3), rationale: 'Syntetisk testuge til 4229', calculation_basis: { opskrift_ids: [OPSKRIFT_A, OPSKRIFT_B, null] },
      ...structuredClone(snapshot()) })
    t.kostplan_v1_approvals.push({ version_id: version, plan_id: plan.id, athlete_id: ATHLETE_ID, approved_at: sendt, approval_kind: 'coach' })
  }
}

export function seed(mandag, now = new Date(mandag + 'T11:00:00Z')) {
  const s = buildSeed({ now })
  const t = s.tables
  for (const a of t.athletes ?? []) if (a.id === ATHLETE_ID) Object.assign(a, { name: 'Atlet W', kcal_target: a.kcal_target ?? 2600, protein_target: a.protein_target ?? 160 })
  for (const name of ['weight_logs', 'meal_logs', 'kostplan_v1_plans', 'kostplan_v1_versions', 'kostplan_v1_approvals', 'kostplan_v1_seen']) t[name] = []
  sendUge(t, mandag)
  return s
}
