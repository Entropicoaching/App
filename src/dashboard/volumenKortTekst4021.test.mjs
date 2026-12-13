import test from 'node:test'
import assert from 'node:assert/strict'
import { installCoachTabsFixture, expand, text, baseProps, ready } from './coachTabsFixture.mjs'
installCoachTabsFixture()
const { default: VolumenKort } = await import('./VolumenKort.jsx')
const show = extra => text(expand(VolumenKort(baseProps(extra))))

test('volumenkortets blokke siger, hvad de maaler', t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-11-03T12:00:00Z') })
  const logs = ready([{ logged_at: '2026-11-03T12:00:00Z', reps_completed: 3, exercises: { name: 'Squat', session_id: 'synthetic-session' } }])
  const weeks = ready([{ id: 'synthetic-week', week_number: 1, start_date: '2026-11-02', sessions: [{ exercises: [{ name: 'Squat', sets: 3 }] }] }])
  for (const coachTabCleanup of [false, true]) {
    const output = show({ coachTabCleanup, athleteLogs: logs, weeks })
    assert.match(output, /Gennemført mod planlagt, denne uge \(sæt\)/)
    assert.match(output, /Gennemførte sæt pr\. uge: direkte \/ i alt/)
    assert.match(output, /Planlagt mod gennemført pr\. uge/)
    assert.match(output, /\d+\s+direkte\s+·\s+\d+\s+i alt/)
    assert.doesNotMatch(output, /Hver celle: direkte sæt/)
    assert.match(output, /Planlagt er sæt, programmet har lagt i ugen; i alt er/)
  }
})

test('en celle med direkte 1 og i alt 1 skrives "1 direkte · 1 i alt"', t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-11-03T12:00:00Z') })
  const logs = ready([{ logged_at: '2026-11-03T12:00:00Z', reps_completed: 3, exercises: { name: 'Squat', session_id: 'synthetic-session' } }])
  const weeks = ready([{ id: 'synthetic-week', week_number: 1, start_date: '2026-11-02', sessions: [{ exercises: [{ name: 'Squat', sets: 3 }] }] }])
  assert.match(show({ athleteLogs: logs, weeks }), /1\s+direkte\s+·\s+1\s+i alt/)
})
