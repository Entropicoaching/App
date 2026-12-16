// 4293: opdigtet "Atlet W" med en fuld kostuge: 5 måltider hver dag i 7 dage, mandag til søndag.
// To dagmenuer skifter (A mandag, B tirsdag osv.). Fødevarernes id følger måltidets plads, som i 4229, så samme vare
// i to måltider eller på to menudage er to varer i indkøbsgrundlaget. Ris og pasta er kogte, så de vises i tørvægt.
import { buildSeed, ATHLETE_ID } from './fixtures.mjs'
import { fridaFood } from './frida-foedevare-4222.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'

const uuid = n => `42930000-0000-4000-8000-${String(n).padStart(12, '0')}`
export const plus = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const MENU = {
  A: [['Morgenmad', [['Havregryn', 90], ['Mælk', 250], ['Banan', 120]]], ['Formiddag', [['Skyr naturel', 250], ['Blåbær', 100]]],
    ['Frokost', [['Rugbrød', 160], ['Kyllingebryst', 120], ['Agurk', 100]]], ['Eftermiddag', [['Æble', 150], ['Mandler', 30], ['Mælk', 200]]],
    ['Aftensmad', [['Ris kogt', 300], ['Laks', 180], ['Broccoli', 200]]]],
  B: [['Morgenmad', [['Havregryn', 90], ['Skyr naturel', 200], ['Banan', 120]]], ['Formiddag', [['Rugbrød', 80], ['Hytteost', 100]]],
    ['Frokost', [['Pasta kogt', 300], ['Kyllingebryst', 150], ['Tomat', 150]]], ['Eftermiddag', [['Æble', 150], ['Mælk', 250]]],
    ['Aftensmad', [['Ris kogt', 280], ['Oksekød hakket', 150], ['Gulerod', 150]]]],
}
export const MAALTIDER = 5
const snapshot = menu => createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: MENU[menu].map(([name, foods], mi) =>
  ({ name, portions: foods.map(([n, g], fi) => ({ grams: g, food: fridaFood(`syn:${menu}${mi}${fi}`, n) })) })) })
// Antal forskellige varenavne i ugen; én linje pr. vare er målet.
export const VARENAVNE = new Set(Object.values(MENU).flatMap(m => m.flatMap(([, foods]) => foods.map(([n]) => n)))).size

export function seed(mandag, now = new Date(mandag + 'T11:00:00Z')) {
  const s = buildSeed({ now })
  const t = s.tables
  for (const a of t.athletes ?? []) if (a.id === ATHLETE_ID) Object.assign(a, { name: 'Atlet W', kcal_target: a.kcal_target ?? 2600, protein_target: a.protein_target ?? 160 })
  for (const name of ['weight_logs', 'meal_logs', 'kostplan_v1_plans', 'kostplan_v1_versions', 'kostplan_v1_approvals', 'kostplan_v1_seen']) t[name] = []
  const sendt = plus(mandag, -2) + 'T10:00:00.000001Z'
  for (let i = 0; i < 7; i++) {
    const plan = { id: uuid(i + 1), athlete_id: ATHLETE_ID, valid_from: plus(mandag, i), status: 'godkendt' }
    const version = uuid(100 + i)
    t.kostplan_v1_plans.push(plan)
    t.kostplan_v1_versions.push({ id: version, plan_id: plan.id, version_no: 1, effective_from: plan.valid_from, portion_guidance: null,
      basis_as_of: plus(mandag, -3), rationale: 'Syntetisk testuge til 4293', calculation_basis: { opskrift_ids: [null, null, null, null, null] },
      ...structuredClone(snapshot(i % 2 ? 'B' : 'A')) })
    t.kostplan_v1_approvals.push({ version_id: version, plan_id: plan.id, athlete_id: ATHLETE_ID, approved_at: sendt, approval_kind: 'coach' })
  }
  return s
}
