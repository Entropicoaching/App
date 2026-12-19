// Ordre 4481 (4474 blindtest: "næste uge" siger ikke "i morgen"). Knappen siger, hvilke dage valget gælder. Syntetiske datoer.
import test from 'node:test'
import assert from 'node:assert/strict'
import { vaelgLinje, VAELG_LINJE } from './vaelgModel4424.mjs'
import { indgangTekst } from './VaelgIndgang4474.mjs'

const uge = fra => Array.from({ length: 7 }, (_, i) => ({ date: new Date(Date.parse(fra + 'T12:00:00Z') + i * 86400000).toISOString().slice(0, 10) }))

test('4481 hverdag: hel uge fra i morgen (søndag i dag) siger i morgen, ikke næste uge', () => {
  assert.equal(vaelgLinje(uge('2026-12-21'), '2026-12-20'), 'Vælg dine retter fra i morgen og frem')
  assert.equal(vaelgLinje([{ date: '2026-12-22' }], '2026-12-21'), 'Vælg dine retter til i morgen')
})

test('4481 lørdag: i morgen er søndag, og valget fortsætter ind i næste uge', () => {
  const dage = [{ date: '2026-12-20' }, ...uge('2026-12-21')]
  assert.equal(vaelgLinje(dage, '2026-12-19'), 'Vælg dine retter fra i morgen og frem')
})

test('4481 senere start og uden dato er som før', () => {
  assert.equal(vaelgLinje(uge('2026-12-21'), '2026-12-17'), VAELG_LINJE)
  assert.equal(vaelgLinje(uge('2026-12-21')), VAELG_LINJE)
  assert.equal(vaelgLinje([{ date: '2026-12-23' }, { date: '2026-12-24' }], '2026-12-19'), 'Vælg dine retter fra ons 23.12.')
})

test('4481 undertekst bevarer 4478s ord måltider', () => {
  assert.match(indgangTekst([{ valgt: 0, alts: [1, 2] }, { valgt: null, alts: [1, 2, 3] }]), /1 af 2 måltider valgt/)
})
