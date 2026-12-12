import test from 'node:test'
import assert from 'node:assert/strict'
import { kostvane, ugeLinje, maalForPlan, KOSTDAGE_MAAL } from './kostvaneModel.mjs'

const snap = { loaded: true, date: '2026-12-14', logs: [], historyRows: [], yesterday: [] }

test('3956: uden kendt plan er målet uændret 4', () => {
  assert.equal(maalForPlan(undefined), KOSTDAGE_MAAL)
  assert.match(kostvane(snap).uge, /^0 af 4 kostdage/)
})

test('3956: plan på 7 dage giver 0 af 7 og 7 dage mere', () => {
  const v = kostvane(snap, false, { planDage: 7 })
  assert.equal(v.maal, 7)
  assert.match(v.uge, /^0 af 7 kostdage i denne uge\./)
  assert.match(v.uge, /7 dage mere til ugens mål/)
})

test('3956: målet nås efter planens dage og ikke før', () => {
  const dage = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18']
  assert.match(ugeLinje(dage, '2026-12-18', 7), /^5 af 7 kostdage/)
  assert.equal(ugeLinje([...dage, '2026-12-19', '2026-12-20'], '2026-12-20', 7), 'Ugens mål er nået: 7 kostdage.')
})

test('3956: ugyldig planlængde falder tilbage og loftet er 7', () => {
  assert.equal(maalForPlan(0), 4)
  assert.equal(maalForPlan(NaN), 4)
  assert.equal(maalForPlan(12), 7)
})
