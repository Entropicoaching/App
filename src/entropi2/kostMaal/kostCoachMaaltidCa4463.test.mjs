// Ordre 4463 (4457 fund 1): coachens måltidslinje skriver ca. og anslået ved skønnede tal som atletens. Syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { mount, text } from './reactFixture.mjs'

registerHooks({ resolve(specifier, context, next) {
  if (specifier === 'react' && context.parentURL === new URL('./KostMaal.mjs', import.meta.url).href)
    return { url: new URL('./reactFixture.mjs', import.meta.url).href, shortCircuit: true }
  return next(specifier, context)
} })
const { default: KostMaal } = await import('./KostMaal.mjs')
const today = '2026-11-02'
const athlete = { id: 'synthetic-t', kcal_target: 2400, protein_target: 160, bodyweight: 80 }
function render(rows) {
  return text(mount(KostMaal, { enabled: true, athlete: { ...athlete }, today, session: { user: { id: 'synthetic-coach' } },
    readContext: { coachId: 'synthetic-coach', day: today, athleteIds: [athlete.id] },
    coachNutrition: { coachId: 'synthetic-coach', day: today, athleteIds: [athlete.id],
      from: '2026-10-27', through: today, state: 'ready', complete: true, targets: [], rows } }).render())
}
const ude = { id: 'a', athlete_id: athlete.id, date: today, meal: 'Frokost', kcal: 509, protein: 25, carb: 56, fat: 20 }
const kendt = { id: 'b', athlete_id: athlete.id, date: today, meal: 'Aftensmad', kcal: 570, protein: 49, carb: 29, fat: 29 }

test('4463: skønnet spist ude står som ca. og anslået hos coachen', () => {
  const out = render([ude])
  assert.ok(out.includes('Frokost · 509 kcal · 25 g protein · ca. 56 g kulhydrat · ca. 20 g fedt (anslået)'), out)
})

test('4463: kendte tal er uændrede hos coachen', () => {
  const out = render([kendt])
  assert.ok(out.includes('Aftensmad · 570 kcal · 49 g protein · 29 g kulhydrat · 29 g fedt'), out)
  assert.ok(!out.includes('anslået'))
})
