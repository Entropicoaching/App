import test from 'node:test'
import assert from 'node:assert/strict'
import { kostvane, maalFoerStart, KOSTDAGE_MAAL } from './kostvaneModel.mjs'

// Fast dato: søndag 13. dec. aften, planen starter mandag 14. dec.
const soendag = { loaded: true, date: '2026-12-13', logs: [], historyRows: [], yesterday: [] }
const mandag = { ...soendag, date: '2026-12-14' }

test('3968: godkendt plan før start giver 7 dage i stedet for 4', () => {
  const v = kostvane(soendag, false, { planKommende: 7 })
  assert.equal(v.maal, 7)
  assert.match(v.uge, /^0 af 7 kostdage/)
  // 4001: en søndag kan ikke nå 7 dage mere i denne uge; mandag kan.
  assert.match(v.uge, /Ugen slutter søndag, og målet starter forfra mandag/)
  assert.match(kostvane(mandag, false, { planKommende: 7 }).uge, /7 dage mere til ugens mål/)
  assert.doesNotMatch(v.uge, /4/)
})

test('3968: uden plan er teksten uændret 0 af 4', () => {
  assert.equal(maalFoerStart(undefined, undefined), KOSTDAGE_MAAL)
  const v = kostvane(soendag)
  assert.match(v.uge, /^0 af 4 kostdage/)
  assert.match(v.uge, /Ugen slutter søndag/)
  assert.match(kostvane(mandag).uge, /4 dage mere til ugens mål/)
})

test('3968: kørende plan (planDage) går forud, og ugyldig planKommende falder tilbage', () => {
  assert.equal(kostvane(mandag, false, { planDage: 5, planKommende: 7 }).maal, 5)
  assert.equal(kostvane(mandag, false, { planKommende: 0 }).maal, 4)
  assert.equal(kostvane(mandag, false, { planKommende: 12 }).maal, 7)
})
