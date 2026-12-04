// Ordre 2921: Program-fanen viser "Sidste log: <dato>" eller "Intet logget endnu" fra de logs, fanen allerede har hentet.
import test from 'node:test'
import assert from 'node:assert/strict'
import { installCoachTabsFixture, expand, text, baseProps, ready } from './coachTabsFixture.mjs'
installCoachTabsFixture()
const { default: Program } = await import('./ProgramTab.jsx')
const vis = extra => text(expand(Program(baseProps({ weeks: ready([{ id: 'w', week_number: 1, sessions: [] }]), ...extra }))))
const rk = (logged_at, skipped = false) => ({ exercise_id: 'e', set_number: 1, weight: 100, reps_completed: 5, logged_at, skipped, exercises: { name: 'Squat', session_id: 's', sessions: { title: 'Pas', weeks: { week_number: 1 } } } })

test('nyeste ikke sprungne log står som dato', () => {
  assert.match(vis({ athleteLogs: ready([rk('2026-11-20T10:00:00Z'), rk('2026-12-01T10:00:00Z'), rk('2026-12-03T10:00:00Z', true)]) }), /Sidste log: 1\. dec\./)
})
test('ingen logs: Intet logget endnu', () => {
  assert.match(vis({ athleteLogs: ready([]) }), /Intet logget endnu/)
})
test('logs der ikke er hentet endnu eller fejlede: ingen linje', () => {
  for (const state of ['loading', 'error']) {
    const logs = Object.assign([], { coachRead: { state, athleteId: 'synthetic-a', retry() {} } })
    assert.doesNotMatch(vis({ athleteLogs: logs }), /Intet logget endnu|Sidste log/)
  }
})
