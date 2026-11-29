import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { mount, text } from './reactFixture.mjs'
import { kostlogTekst } from './nutritionWeek.mjs'

registerHooks({ resolve(specifier, context, next) {
  if (specifier === 'react' && context.parentURL === new URL('./KostMaal.mjs', import.meta.url).href)
    return { url: new URL('./reactFixture.mjs', import.meta.url).href, shortCircuit: true }
  return next(specifier, context)
} })
const { default: KostMaal } = await import('./KostMaal.mjs')
const today = '2026-11-02'
const row = (i, date) => ({ id: `s${i}`, athlete_id: 'synthetic-t', date, meal: 'Havregryn', kcal: 500, protein: 20 })
const fixture = (dates, targets = true) => ({ enabled: true, today,
  athlete: targets ? { id: 'synthetic-t', kcal_target: 2400, protein_target: 160 } : { id: 'synthetic-t' },
  session: { user: { id: 'synthetic-coach' } },
  readContext: { coachId: 'synthetic-coach', day: today, athleteIds: ['synthetic-t'] },
  coachNutrition: { coachId: 'synthetic-coach', day: today, athleteIds: ['synthetic-t'], from: '2026-10-27',
    through: today, state: 'ready', complete: true, targets: [], rows: dates.map((d, i) => row(i, d)) } })
const out = p => text(mount(KostMaal, p).render())
const count = (s, part) => s.split(part).length - 1

test('seneste kostlog: i dag, i går og for N dage siden', () => {
  assert.equal(kostlogTekst('2026-11-02', today), 'Seneste kostlog: i dag')
  assert.equal(kostlogTekst('2026-11-01', today), 'Seneste kostlog: i går')
  assert.equal(kostlogTekst('2026-10-24', today), 'Seneste kostlog: for 9 dage siden')
  assert.equal(kostlogTekst(null, today), 'Ingen kostlog endnu')
})

test('linjen står én gang ved 1 og 2 loggede dage uden kostmål', () => {
  for (const [dates, expected] of [[['2026-11-02'], 'i dag'], [['2026-10-31', '2026-10-30'], 'for 2 dage siden']]) {
    const s = out(fixture(dates, false))
    assert.equal(count(s, 'Seneste kostlog'), 1)
    assert.ok(s.includes(`Seneste kostlog: ${expected}`))
    assert.doesNotMatch(s, /Seneste 7 dage: gns\./)
  }
})

test('linjen står én gang sammen med ugesnit, og i går vises', () => {
  const s = out(fixture(['2026-11-01', '2026-10-31', '2026-10-30']))
  assert.equal(count(s, 'Seneste kostlog'), 1)
  assert.ok(s.includes('Seneste kostlog: i går'))
  assert.match(s, /Seneste 7 dage: gns\./)
})

test('ingen log giver Ingen kostlog endnu, én gang', () => {
  const s = out(fixture([], false))
  assert.equal(count(s, 'Ingen kostlog endnu'), 1)
  assert.doesNotMatch(s, /Seneste kostlog/)
})
