// Ordre 3936: "Ingen kostlog endnu" må ikke stå, når atleten har måltider i vinduet (også uden kcal eller protein).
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
const { nutritionBasis, nutritionLastLog } = await import('./nutritionWeek.mjs')
const today = '2026-11-02'
const fixture = rows => ({ enabled: true, today, athlete: { id: 'synthetic-t' }, session: { user: { id: 'synthetic-coach' } },
  readContext: { coachId: 'synthetic-coach', day: today, athleteIds: ['synthetic-t'] },
  coachNutrition: { coachId: 'synthetic-coach', day: today, athleteIds: ['synthetic-t'], from: '2026-10-27',
    through: today, state: 'ready', complete: true, targets: [], rows } })
const udenTal = { id: 's0', athlete_id: 'synthetic-t', date: '2026-11-01', meal: 'Havregryn', kcal: null, protein: null }

test('3936: måltid uden kcal og protein giver ikke Ingen kostlog endnu', () => {
  const s = text(mount(KostMaal, fixture([udenTal])).render())
  assert.doesNotMatch(s, /Ingen kostlog endnu/)
  assert.match(s, /Kostlog uden kcal eller protein de seneste 7 dage/)
})

test('3936: uden nogen måltider i vinduet står Ingen kostlog endnu stadig', () => {
  const props = fixture([])
  assert.equal(nutritionLastLog(props, nutritionBasis(props)).text, 'Ingen kostlog endnu')
})
