// 4264 (Marc 15. dec.: "det skal være iniativt"): indkøbsknappen viser antal varer, 0 varer giver ingen knap, og Næste nævner retten. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { indkoebKnapTekst, indkoebKnapSkjult } from './ApprovedPlanShopping.mjs'
import { naesteKnapTekst } from './kostIDagModel.mjs'

test('4264: knappen viser antal varer før tryk; 0 varer skjuler knappen', () => {
  const liste = n => ({ complete: true, result: { items: Array.from({ length: n }, (_, i) => i) } })
  assert.equal(indkoebKnapTekst(liste(12)), 'Indkøb (12 varer)')
  assert.equal(indkoebKnapSkjult(liste(12)), false)
  assert.equal(indkoebKnapSkjult(liste(0)), true)
  assert.equal(indkoebKnapSkjult({ complete: false, phase: 'loading' }), false)
  assert.equal(indkoebKnapSkjult(null), false)
})

test('4264: Næste nævner retten, og efter et spist måltid står næste åbne ret', () => {
  const maaltider = [{ id: 'a', name: 'Havregrød', eaten: true }, { id: 'b', name: 'Kylling med ris' }, { id: 'c', name: 'Skyr med bær' }]
  const aaben = maaltider.filter(m => !m.eaten)
  assert.equal(naesteKnapTekst(aaben[0]), 'Næste: Kylling med ris')
  assert.equal(naesteKnapTekst(aaben.slice(1)[0]), 'Næste: Skyr med bær')
})
