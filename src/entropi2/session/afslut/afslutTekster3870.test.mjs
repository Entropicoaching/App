import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { sessionFeeling } from './sessionFeelingModel.mjs'

const kilde = navn => readFileSync(new URL(navn, import.meta.url), 'utf8')
const SPOERGSMAAL = 'Hvor hårdt var hele passet? (RPE 0 til 10, hvor 10 er det hårdeste, du kan)'

test('afslutningens vurdering bruger almindelige ord i begge visninger', () => {
  const dom = kilde('./sessionFeelingDom.mjs'), view = kilde('./SessionFeelingView.mjs')
  assert.ok(dom.includes('Kun til dig selv. Svaret bliver på telefonen og sendes ikke til din coach.'))
  assert.ok(dom.includes(SPOERGSMAAL) && view.includes(SPOERGSMAAL))
  assert.ok(view.includes("'Vælg hvor hårdt'"))
  assert.ok(view.includes('Vælg hvor hårdt passet var og din energi. Noten er valgfri.'))
  for (const tekst of [dom, view]) assert.doesNotMatch(tekst, /Lokal kladde|Vælg RPE|Samlet RPE/)
})

test('fejltekster for hårdhed er på almindeligt dansk', () => {
  assert.equal(sessionFeeling({ energy: 3 }).errors.rpe, 'Vælg hvor hårdt hele passet var.')
  assert.equal(sessionFeeling({ rpe: 11, energy: 3 }).errors.rpe, 'Vælg et tal fra 0 til 10 (halve tal er tilladt).')
})
