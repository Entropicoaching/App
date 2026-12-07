import { test } from 'node:test'
import assert from 'node:assert/strict'
import { findKopieretUge } from './programKopiFokus3069.mjs'

const uge = (id, nr, sessions = []) => ({ id, week_number: nr, sessions })
test('finder den nye uge og dens første træning', () => {
  const weeks = [uge('a', 1, [{ id: 's1', session_order: 1 }]), uge('b', 2, [{ id: 's3', session_order: 2 }, { id: 's2', session_order: 1 }])]
  const valg = findKopieretUge({ foerIds: new Set(['a']), weeks })
  assert.equal(valg.week.id, 'b')
  assert.equal(valg.session.id, 's2')
})
test('ingen ny uge endnu giver null', () => {
  assert.equal(findKopieretUge({ foerIds: new Set(['a']), weeks: [uge('a', 1)] }), null)
})
test('ny uge uden træninger giver uge uden session', () => {
  assert.equal(findKopieretUge({ foerIds: new Set(), weeks: [uge('b', 2)] }).session, null)
})
