import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { mount, text } from './reactFixture.mjs'
import { nutritionWeek } from './nutritionWeek.mjs'

registerHooks({ resolve(specifier, context, next) {
  if (specifier === 'react' && context.parentURL === new URL('./KostMaal.mjs', import.meta.url).href)
    return { url: new URL('./reactFixture.mjs', import.meta.url).href, shortCircuit: true }
  return next(specifier, context)
} })
const { default: KostMaal } = await import('./KostMaal.mjs')
const today = '2026-11-02'
const athlete = { id: 'synthetic-m', kcal_target: 2400, protein_target: 160, bodyweight: 80 }
function fixture(rows) {
  return { enabled: true, athlete: { ...athlete }, today, session: { user: { id: 'synthetic-coach' } },
    readContext: { coachId: 'synthetic-coach', day: today, athleteIds: [athlete.id] },
    coachNutrition: { coachId: 'synthetic-coach', day: today, athleteIds: [athlete.id],
      from: '2026-10-27', through: today, state: 'ready', complete: true, targets: [], rows } }
}
const render = p => text(mount(KostMaal, p).render())
const meal = (id, date, name, extra) => ({ id, athlete_id: athlete.id, date, meal: name, kcal: 650, protein: 45, ...extra })

test('seneste maaltid viser alle makroer', () => {
  const out = render(fixture([meal('a', today, 'Kylling og ris', { carb: 70, fat: 20 })]))
  assert.ok(out.includes('Kylling og ris · 650 kcal · 45 g protein · 70 g kulhydrat · 20 g fedt'), out)
})

test('null fedt udelades, ikke 0', () => {
  const out = render(fixture([meal('a', today, 'Skyr', { carb: '12,5', fat: null })]))
  assert.ok(out.includes('Skyr · 650 kcal · 45 g protein · 12,5 g kulhydrat'), out)
  assert.ok(!/Skyr[^\n]*fedt/.test(out) && !out.includes(' 0 g fedt'))
})

test('ugesnit med kulhydrat og fedt', () => {
  const rows = [0, 1, 2].map(i => meal('m' + i, ['2026-11-02', '2026-11-01', '2026-10-31'][i], 'Mad', { carb: 300, fat: 80 }))
  const w = nutritionWeek(fixture(rows))
  assert.equal(w.carb, 300); assert.equal(w.fat, 80)
  assert.equal(w.text, 'Seneste 7 dage: gns. 650 kcal / 45 g protein / 300 g kulhydrat / 80 g fedt (3 loggede dage)')
  assert.ok(render(fixture(rows)).includes(w.text))
})

test('ugesnit uden kulhydrat er uaendret, og en dag uden fedt fjerner kun fedt', () => {
  const rows = [0, 1, 2].map(i => meal('m' + i, ['2026-11-02', '2026-11-01', '2026-10-31'][i], 'Mad'))
  const w = nutritionWeek(fixture(rows))
  assert.equal(w.carb, null); assert.equal(w.fat, null)
  assert.equal(w.text, 'Seneste 7 dage: gns. 650 kcal / 45 g protein (3 loggede dage)')
  const some = [0, 1, 2].map(i => meal('m' + i, ['2026-11-02', '2026-11-01', '2026-10-31'][i], 'Mad', { carb: 100, fat: i === 1 ? null : 50 }))
  assert.equal(nutritionWeek(fixture(some)).text, 'Seneste 7 dage: gns. 650 kcal / 45 g protein / 100 g kulhydrat (3 loggede dage)')
})
