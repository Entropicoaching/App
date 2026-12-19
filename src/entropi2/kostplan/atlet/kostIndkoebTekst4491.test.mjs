import test from 'node:test'
import assert from 'node:assert/strict'
import { indkoebStatusTekst } from './ApprovedPlanShopping.mjs'

test('kostIndkoebTekst4491: status for ingen, nogle, alle og én vare', () => {
  assert.equal(indkoebStatusTekst(11, 0), 'Køb 11 varer')
  assert.equal(indkoebStatusTekst(11, 4), '4 af 11 købt')
  assert.equal(indkoebStatusTekst(11, 11), 'Alt er købt')
  assert.equal(indkoebStatusTekst(1, 0), 'Køb 1 vare')
  assert.equal(indkoebStatusTekst(1, 1), 'Alt er købt')
})
