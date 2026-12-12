// Ordre 3950: coachens kostfane siger ikke "Ingen kostlog endnu" og "N af 7 dage" samtidig.
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { mount, text } from '../entropi2/kostMaal/reactFixture.mjs'

registerHooks({ resolve(specifier, context, next) {
  if (specifier === 'react' && context.parentURL === new URL('../entropi2/kostMaal/KostMaal.mjs', import.meta.url).href)
    return { url: new URL('../entropi2/kostMaal/reactFixture.mjs', import.meta.url).href, shortCircuit: true }
  return next(specifier, context)
} })
const { default: KostMaal } = await import('../entropi2/kostMaal/KostMaal.mjs')
const today = '2026-11-02'
const fixture = planLoggedDays => ({ enabled: true, today, athlete: { id: 'synthetic-t' }, session: { user: { id: 'synthetic-coach' } },
  readContext: { coachId: 'synthetic-coach', day: today, athleteIds: ['synthetic-t'] }, planLoggedDays,
  coachNutrition: { coachId: 'synthetic-coach', day: today, athleteIds: ['synthetic-t'], from: '2026-10-27',
    through: today, state: 'ready', complete: true, targets: [], rows: [] } })
const vis = n => text(mount(KostMaal, fixture(n)).render())

test('3950: 0 dage logget giver kun Ingen kostlog endnu', () => {
  for (const n of [0, null, undefined]) {
    const s = vis(n)
    assert.match(s, /Ingen kostlog endnu/); assert.doesNotMatch(s, /af 7 dage logget/)
  }
})
test('3950: 1 dag logget giver 1 af 7 dage logget og intet Ingen kostlog', () => {
  const s = vis(1)
  assert.match(s, /1 af 7 dage logget/); assert.doesNotMatch(s, /Ingen kostlog/)
})
test('3950: 7 dage giver 7 af 7 dage og intet Ingen kostlog', () => {
  const s = vis(7)
  assert.match(s, /7 af 7 dage logget/); assert.doesNotMatch(s, /Ingen kostlog/)
})
