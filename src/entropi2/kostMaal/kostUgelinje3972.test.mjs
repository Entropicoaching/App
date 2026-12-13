import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { mount, nodes, text } from './reactFixture.mjs'
registerHooks({ resolve(specifier, context, next) {
  if (specifier === 'react' && context.parentURL === new URL('./KostMaal.mjs', import.meta.url).href)
    return { url: new URL('./reactFixture.mjs', import.meta.url).href, shortCircuit: true }
  return next(specifier, context)
} })
const { default: KostMaal } = await import('./KostMaal.mjs')
const { nutritionGoalWeek } = await import('./nutritionWeek.mjs')

// 3972: fast dato, søndag 13. dec. 2026 aften. Én kort sætning pr. mål; blokke uden loggede dage vises ikke.
const today = '2026-12-13'
function fixture() {
  return { enabled: true, athlete: { id: 'synthetic-athlete', kcal_target: 2000, protein_target: 150 }, today,
    session: { user: { id: 'synthetic-coach' } },
    readContext: { coachId: 'synthetic-coach', day: today, athleteIds: ['synthetic-athlete'] },
    coachNutrition: { coachId: 'synthetic-coach', day: today, athleteIds: ['synthetic-athlete'],
      from: '2026-12-07', through: today, state: 'ready', complete: true, targets: [], rows: [] } }
}
function meal(p, date, kcal, protein) {
  p.coachNutrition.rows.push({ id: `meal-${p.coachNutrition.rows.length}`, athlete_id: p.athlete.id, date, kcal, protein, meal: 'Synthetic meal' })
}
const goalLines = p => nodes(mount(KostMaal, p).render(), n => n.type === 'p' && /^(Energi|Protein) mod (kostplanen|profilens mål)/.test(text(n))).map(text)

test('ingen loggede dage: ugelinjen vises ikke', () => {
  const p = fixture()
  assert.equal(nutritionGoalWeek(p), null)
  assert.deepEqual(goalLines(p), [])
})

test('én logget dag under målet: én sætning pr. mål, uden gammel samlelinje', () => {
  const p = fixture(); meal(p, '2026-12-12', 500, 20)
  assert.deepEqual(goalLines(p), ['Energi mod profilens mål: ramt 0 af 6 dage. Protein mod profilens mål: ramt 0 af 6 dage.'])
  const out = nutritionGoalWeek(p).text
  assert.doesNotMatch(out, /Seneste 7 dage|·|loggede? dag|;/)
})

test('kun ét mål sat: kun den ene sætning', () => {
  const p = fixture(); p.athlete.protein_target = null; meal(p, '2026-12-12', 2000, 150)
  assert.deepEqual(goalLines(p), ['Energi mod profilens mål: ramt 1 af 6 dage.'])
})

test('plan fra mandag uden loggede plandage: kun profilens dage vises', () => {
  const p = fixture(); meal(p, '2026-12-11', 2000, 150)
  p.planDays = [{ date: today, state: 'approved', targets: { kcal: 2500, protein: 160 } }]
  const out = nutritionGoalWeek(p).text
  assert.doesNotMatch(out, /mod kostplanen/)
  assert.match(out, /^Energi mod profilens mål på øvrige dage: ramt 1 af 6 dage\. Protein mod profilens mål på øvrige dage: ramt 1 af 6 dage\.$/)
})

test('plandage med log og øvrige dage uden log: kun plandagene vises', () => {
  const p = fixture(); meal(p, today, 2500, 160)
  p.planDays = [{ date: today, state: 'approved', targets: { kcal: 2500, protein: 160 } }]
  const out = nutritionGoalWeek(p).text
  assert.match(out, /^Energi mod kostplanen: ramt 1 af 1 dag\. Protein mod kostplanen: ramt 1 af 1 dag\.$/)
})
