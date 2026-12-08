import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { naesteCheckin } from './CoachWeeklyCheckin.mjs'

// Ordre 3151: efter Send svar viser coachens check-in "Næste check-in (N tilbage)" til næste ventende atlet.
const athletes = [{ id: 'synthetic-a' }, { id: 'synthetic-b' }, { id: 'synthetic-c' }, { id: 'synthetic-d' }]
const signaler = {
  'synthetic-a': { week_start: '2026-11-30', sent_at: '2026-12-06T08:00:00Z' },
  'synthetic-c': { week_start: '2026-11-30', sent_at: '2026-12-06T09:00:00Z' },
  'synthetic-d': { week_start: '2026-11-30', sent_at: '2026-12-05T18:00:00Z' },
}

test('næste er den ældste ventende ud over den åbne atlet, og tallet tæller dem alle', () => {
  const { next, count } = naesteCheckin(signaler, athletes, 'synthetic-a')
  assert.equal(next.id, 'synthetic-d')
  assert.equal(count, 2)
})

test('ingen ventende, ingen atleter eller kun den åbne: intet næste', () => {
  assert.deepEqual(naesteCheckin({}, athletes, 'synthetic-a'), { next: null, count: 0 })
  assert.deepEqual(naesteCheckin(signaler, undefined, 'synthetic-a'), { next: null, count: 0 })
  assert.deepEqual(naesteCheckin({ 'synthetic-a': signaler['synthetic-a'] }, athletes, 'synthetic-a'), { next: null, count: 0 })
})

test('Dashboard giver OversigtTab openProfile og athletes, og OversigtTab sender dem til check-in', () => {
  const dashboard = readFileSync(new URL('../../Dashboard.jsx', import.meta.url), 'utf8')
  assert.match(dashboard, /<OversigtTab \{\.\.\.\{[\s\S]{0,700}volumenKortFactory, weeks, weightTrend, openProfile, athletes,\s*\}\} \/>/)
  const oversigt = readFileSync(new URL('../../dashboard/OversigtTab.jsx', import.meta.url), 'utf8')
  assert.match(oversigt, /<CoachWeeklyCheckin [^>]*athletes=\{athletes\} coachId=\{session\?\.user\?\.id\} openProfile=\{openProfile\}/)
  const source = readFileSync(new URL('./CoachWeeklyCheckin.mjs', import.meta.url), 'utf8')
  assert.match(source, /`Næste check-in \(\$\{state\.count\} tilbage\) →`/)
  assert.match(source, /openProfile\(next, 'oversigt', 'inbox'\)/)
  assert.match(source, /answered === athleteId \? h\(NaesteCheckin/)
})
