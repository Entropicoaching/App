// ORDRE 3179: fast syntetisk program over ugeskiftet søndag 6. dec. til mandag 7. dec. 2026, uafhængigt af den frosne tid.
// Uge 1 (30. nov.) har pas mandag, onsdag og fredag; uge 2 (7. dec.) har pas mandag og torsdag. Kostplan hver dag i to uger.
import { buildSeed, ATHLETE_ID } from './fixtures.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'

export const UGE2_ID = '44444444-3179-4179-8179-444444444402'
// Samme vægur i København og i UTC: søndag 23:30, mandag 00:30, mandag 08:00.
export const TIDER = [
  { navn: 'cph-son-2330', tz: 'Europe/Copenhagen', at: '2026-12-06T23:30:00+01:00', dag: '2026-12-06' },
  { navn: 'cph-man-0030', tz: 'Europe/Copenhagen', at: '2026-12-07T00:30:00+01:00', dag: '2026-12-07' },
  { navn: 'cph-man-0800', tz: 'Europe/Copenhagen', at: '2026-12-07T08:00:00+01:00', dag: '2026-12-07' },
  { navn: 'utc-son-2330', tz: 'UTC', at: '2026-12-06T23:30:00Z', dag: '2026-12-07' },
  { navn: 'utc-man-0030', tz: 'UTC', at: '2026-12-07T00:30:00Z', dag: '2026-12-07' },
  { navn: 'utc-man-0800', tz: 'UTC', at: '2026-12-07T08:00:00Z', dag: '2026-12-07' },
]

const uuid = n => `31790000-0000-4000-8000-${String(n).padStart(12, '0')}`
const plus = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const food = (id, name) => ({ id, name, preparation: 'syntetisk', basisGrams: 100,
  nutrientsPer100g: { energyKcal: 150, proteinG: 10, carbohydrateG: 15, fatG: 4 },
  source: { citation: 'syntetisk fixture', verification: 'syntetisk' } })

export function ugeskifteSeed({ kost = true } = {}) {
  const s = buildSeed({ now: new Date('2026-12-06T12:00:00+01:00') })
  const t = s.tables
  const uge1 = t.weeks[0].id
  t.weeks.push({ id: UGE2_ID, athlete_id: ATHLETE_ID, week_number: 2, block_name: 'Base', start_date: '2026-12-07' })
  const pas = [[uge1, 1, 0], [uge1, 2, 2], [uge1, 3, 4], [UGE2_ID, 4, 0], [UGE2_ID, 5, 3]]
  t.sessions = pas.map(([w, n, wd], i) => ({ id: uuid(100 + n), week_id: w, title: `Dag ${w === uge1 ? i + 1 : i - 2}`, session_order: w === uge1 ? i + 1 : i - 2,
    weekday: wd, athlete_rating: null, athlete_comment: null }))
  t.exercises = pas.map(([, n]) => ({ id: uuid(200 + n), session_id: uuid(100 + n), name: `Øvelse ${n}`, sets: 1, reps: '5', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 80 }))
  t.exercise_logs = []
  t.readiness_logs = []
  t.weekly_checkin_v1 = []
  if (kost) {
    for (const name of ['kostplan_v1_plans', 'kostplan_v1_versions', 'kostplan_v1_approvals', 'kostplan_v1_seen', 'meal_logs', 'weight_logs']) t[name] = t[name] ?? []
    const snap = createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: [
      { name: 'Frokost', portions: [{ grams: 300, food: food('syn:frokost', 'Syntetisk frokostret') }] },
      { name: 'Aftensmad', portions: [{ grams: 400, food: food('syn:aften', 'Syntetisk aftensret') }] }] })
    for (let i = 0; i < 14; i++) {
      const plan = { id: uuid(300 + i), athlete_id: ATHLETE_ID, valid_from: plus('2026-11-30', i), status: 'godkendt' }
      t.kostplan_v1_plans.push(plan)
      t.kostplan_v1_versions.push({ id: uuid(400 + i), plan_id: plan.id, version_no: 1, effective_from: plan.valid_from, portion_guidance: null,
        basis_as_of: '2026-11-28', rationale: 'Syntetisk uge til 3179', ...structuredClone(snap) })
      t.kostplan_v1_approvals.push({ version_id: uuid(400 + i), plan_id: plan.id, athlete_id: ATHLETE_ID, approved_at: '2026-11-28T10:00:00.000001Z', approval_kind: 'coach' })
    }
  }
  return s
}
