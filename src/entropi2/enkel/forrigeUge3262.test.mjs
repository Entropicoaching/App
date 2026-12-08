// Ordre 3262: "Fra sidste uge" vises kun om mandagen, kun med dateret forrige uge, og kun pas uden en eneste log.
import test from 'node:test'
import assert from 'node:assert/strict'
import { forrigeUgeMandag, pasUdenLogs, readForrigeUgeLogs } from './forrigeUge.mjs'

const uge = (id, start, sessions = []) => ({ id, start_date: start, sessions })
const forrige = uge('w1', '2026-11-30', [
  { id: 's1', weekday: 6, exercises: [{ id: 'e1', sets: 3 }] },
  { id: 's2', weekday: 4, exercises: [{ id: 'e2', sets: 2 }] },
  { id: 's3', weekday: 2, exercises: [] },
])
const nu = uge('w2', '2026-12-07')
const maaned = (dag) => new Date(`2026-12-${dag}T09:00:00+01:00`)

test('3262: kun mandag giver forrige uge', () => {
  assert.equal(forrigeUgeMandag({ allWeeks: [forrige, nu], currentWeek: nu, now: maaned('07') })?.id, 'w1')
  assert.equal(forrigeUgeMandag({ allWeeks: [forrige, nu], currentWeek: nu, now: maaned('08') }), null)
  assert.equal(forrigeUgeMandag({ allWeeks: [forrige, nu], currentWeek: nu, now: maaned('13') }), null)
})

test('3262: uden startdato eller uden forrige uge intet kort', () => {
  assert.equal(forrigeUgeMandag({ allWeeks: [{ ...forrige, start_date: null }, nu], currentWeek: nu, now: maaned('07') }), null)
  assert.equal(forrigeUgeMandag({ allWeeks: [forrige, { ...nu, start_date: null }], currentWeek: { ...nu, start_date: null }, now: maaned('07') }), null)
  assert.equal(forrigeUgeMandag({ allWeeks: [nu], currentWeek: nu, now: maaned('07') }), null)
  assert.equal(forrigeUgeMandag({ allWeeks: [uge('w0', '2026-11-23'), nu], currentWeek: nu, now: maaned('07') }), null)
})

test('3262: pas med en eneste log eller uden øvelser vises ikke', () => {
  assert.deepEqual(pasUdenLogs(forrige, []).map(p => p.id), ['s1', 's2'])
  assert.deepEqual(pasUdenLogs(forrige, [{ exercise_id: 'e2', set_number: 1 }]).map(p => p.id), ['s1'])
})

test('3262: læsefejl giver null, så intet kort vises', async () => {
  const fejl = { from: () => ({ select: () => ({ eq: () => ({ in: async () => ({ error: { message: 'x' } }) }) }) }) }
  assert.equal(await readForrigeUgeLogs({ athleteId: 'a', week: forrige, client: fejl }), null)
  const ok = { from: () => ({ select: () => ({ eq: () => ({ in: async () => ({ data: [{ exercise_id: 'e1', set_number: 1 }] }) }) }) }) }
  assert.equal((await readForrigeUgeLogs({ athleteId: 'a', week: forrige, client: ok })).length, 1)
})
