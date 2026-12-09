// Ordre 3420: ens e1RM med flydende støj (99 kg x 2 = 105.6, 96 kg x 3 = 105.60000000000001)
// skal følge den skrevne regel: tungeste vægt, ellers første dato. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { personalRecords } from './personalRecords.mjs'
import { bestWeeklySet } from './weekOverview.mjs'

const now = new Date('2026-11-03T12:00:00Z')
const row = (day, weight, reps) => ({
  exercise_id: `Squat-${day}-${weight}`, logged_at: day, weight, reps_completed: reps,
  exercises: { name: 'Squat', sessions: { weeks: { block_name: 'Styrke' } } },
})

test('3420: bedste e1RM ved ens værdi vælger tungeste sæt, uanset rækkefølge', () => {
  for (const rows of [[row('2026-10-01', 96, 3), row('2026-10-02', 99, 2)], [row('2026-10-02', 99, 2), row('2026-10-01', 96, 3)]]) {
    const best = personalRecords({ entropi2: true, now, fremgangLogs: rows }, now).lifts[0].bestEstimate
    assert.equal(best.weight, 99)
    assert.equal(best.date, '2026-10-02')
  }
})

test('3420: ens e1RM og ens vægt viser første dato', () => {
  const rows = [row('2026-10-05', 105, 2), row('2026-10-01', 105, 2)]
  const best = personalRecords({ entropi2: true, now, fremgangLogs: rows }, now).lifts[0].bestEstimate
  assert.equal(best.date, '2026-10-01')
})

test('3420: ugens bedste sæt ved ens e1RM er det tungeste', () => {
  const base = { lift: 'Squat', logged_at: '2026-10-01T10:00:00Z' }
  const rows = [{ ...base, weight: 96, reps_completed: 3, repZone: '1-3' }, { ...base, weight: 99, reps_completed: 2, repZone: '1-3' }]
  assert.equal(bestWeeklySet(rows, 'Squat', '2026-09-28', '2026-10-04T23:59:59Z').weight, 99)
  assert.equal(bestWeeklySet([...rows].reverse(), 'Squat', '2026-09-28', '2026-10-04T23:59:59Z').weight, 99)
})
