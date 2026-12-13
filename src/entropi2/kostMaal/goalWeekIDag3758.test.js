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
const { iDagIkkeVurderet } = await import('../analysis/kostDageModPlan.mjs')

// 3758: falsk ur. I dag er 2026-11-02 om formiddagen; seks afsluttede dage ramte målet, i dag er halvt logget.
const today = '2026-11-02'
const DAYS = ['2026-10-27', '2026-10-28', '2026-10-29', '2026-10-30', '2026-10-31', '2026-11-01']
function fixture() {
  return { enabled: true, athlete: { id: 'synthetic-athlete', kcal_target: 2000, protein_target: 150 }, today,
    session: { user: { id: 'synthetic-coach' } },
    readContext: { coachId: 'synthetic-coach', day: today, athleteIds: ['synthetic-athlete'] },
    coachNutrition: { coachId: 'synthetic-coach', day: today, athleteIds: ['synthetic-athlete'],
      from: '2026-10-27', through: today, state: 'ready', complete: true, targets: [], rows: [] } }
}
function meal(p, date, kcal, protein) {
  p.coachNutrition.rows.push({ id: `meal-${p.coachNutrition.rows.length}`, athlete_id: p.athlete.id, date, kcal, protein, meal: 'Synthetic meal' })
}
const line = p => {
  const found = nodes(mount(KostMaal, p).render(), n => n.type === 'p' && /^(Energi|Protein) mod (kostplanen|profilens mål)|^Kostplanen: i dag/.test(text(n)))
  assert.equal(found.length, 1); return text(found[0])
}
const planDays = targets => [...DAYS, today].map(date => ({ date, state: 'approved', targets }))

test('fælles regel: i dag tæller som nået, men aldrig som ikke nået; andre dage vurderes altid', () => {
  assert.equal(iDagIkkeVurderet(today, today, false), true)
  assert.equal(iDagIkkeVurderet(today, today, true), false)
  assert.equal(iDagIkkeVurderet('2026-11-01', today, false), false)
})

test('profilens mål: halvt logget i dag tæller ikke som ikke nået', () => {
  const p = fixture()
  for (const date of DAYS) meal(p, date, 2000, 150)
  meal(p, today, 600, 40)
  assert.equal(line(p), 'Energi mod profilens mål: ramt 6 af 6 dage. Protein mod profilens mål: ramt 6 af 6 dage.')
})

test('profilens mål: ikke logget i dag tæller heller ikke som ikke nået', () => {
  const p = fixture()
  for (const date of DAYS) meal(p, date, 2000, 150)
  assert.equal(line(p), 'Energi mod profilens mål: ramt 6 af 6 dage. Protein mod profilens mål: ramt 6 af 6 dage.')
})

test('profilens mål: når i dag når målet, tæller den med som dag syv', () => {
  const p = fixture()
  for (const date of DAYS) meal(p, date, 2000, 150)
  meal(p, today, 600, 40); meal(p, today, 1400, 110)
  assert.equal(line(p), 'Energi mod profilens mål: ramt 7 af 7 dage. Protein mod profilens mål: ramt 7 af 7 dage.')
})

test('kostplanen: halvt logget i dag tæller ikke som ikke nået; kun protein nået giver hver sin nævner', () => {
  const p = fixture(); p.planDays = planDays({ kcal: 2500, protein: 160 })
  for (const date of DAYS) meal(p, date, 2500, 160)
  meal(p, today, 900, 60)
  assert.equal(line(p), 'Energi mod kostplanen: ramt 6 af 6 dage. Protein mod kostplanen: ramt 6 af 6 dage.')
  meal(p, today, 400, 110)
  assert.equal(line(p), 'Energi mod kostplanen: ramt 6 af 6 dage. Protein mod kostplanen: ramt 7 af 7 dage.')
})

test('kostplan kun i dag og ikke nået endnu: ingen 0 af 0, profilens dage står som før', () => {
  const p = fixture()
  p.planDays = [{ date: today, state: 'approved', targets: { kcal: 2500, protein: 160 } }]
  for (const date of DAYS) meal(p, date, 2000, 150)
  meal(p, today, 900, 60)
  assert.equal(line(p), 'Kostplanen: i dag ikke nået endnu. Energi mod profilens mål på øvrige dage: ramt 6 af 6 dage. Protein mod profilens mål på øvrige dage: ramt 6 af 6 dage.')
})
