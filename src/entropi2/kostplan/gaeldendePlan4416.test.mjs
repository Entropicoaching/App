// Ordre 4416: én vælger for den gældende kostplan pr. dag. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gaeldende, godkendtStempel, sorterGaeldende } from './gaeldendePlan.mjs'

const k = (navn, fra, godkendt) => ({ navn, fra, godkendt })
const noegle = x => x

test('4416: senest gældende dato først, derefter senest godkendt med mikrosekunder', () => {
  const liste = [k('a13', '2026-12-14', '2026-12-13T09:00:00.000001Z'), k('b15', '2026-12-14', '2026-12-15T18:00:00.000002+00:00'),
    k('b15tidligere', '2026-12-14', '2026-12-15T18:00:00.000001Z'), k('gammeldag', '2026-12-13', '2026-12-16T08:00:00Z')]
  assert.deepEqual(sorterGaeldende(liste, noegle).map(x => x.navn), ['b15', 'b15tidligere', 'a13', 'gammeldag'])
  assert.equal(gaeldende(liste, noegle).valgt.navn, 'b15')
  assert.equal(gaeldende(liste, noegle).tvetydig, false)
})

test('4416: to helt lige er tvetydige; ukendt tid tæller som ældst; tom liste giver null', () => {
  assert.equal(gaeldende([k('x', '2026-12-14', '2026-12-15T18:00:00Z'), k('y', '2026-12-14', '2026-12-15T18:00:00.000Z')], noegle).tvetydig, true)
  assert.equal(gaeldende([k('ukendt', '2026-12-14', null), k('kendt', '2026-12-14', '2026-12-01T00:00:00Z')], noegle).valgt.navn, 'kendt')
  assert.deepEqual(gaeldende([], noegle), { valgt: null, tvetydig: false })
  assert.equal(godkendtStempel('ikke en tid'), null)
  assert.equal(godkendtStempel('2026-12-15T18:00:00.5Z'), godkendtStempel('2026-12-15T18:00:00.500000Z'))
})

test('4416: atletens Kost og coachens kostuge bruger samme vælger, ingen egne kopier af sorteringen', () => {
  const adapter = readFileSync(new URL('./planAdapter.mjs', import.meta.url), 'utf8')
  const coach = readFileSync(new URL('./coach/claudeWeekModel.mjs', import.meta.url), 'utf8')
  for (const kilde of [adapter, coach]) assert.match(kilde, /from '\.\.?\/?(\.\.\/)?gaeldendePlan\.mjs'/)
  assert.doesNotMatch(adapter, /time\.stamp < [a-z]\.time\.stamp/)
  assert.doesNotMatch(coach, /localeCompare\(String\(a\.sentOn\)\)/)
  assert.doesNotMatch(coach, /\(b\.sentAt \|\| 0\) - \(a\.sentAt \|\| 0\)/)
})
