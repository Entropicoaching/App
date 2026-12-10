import test from 'node:test'
import assert from 'node:assert/strict'
import { homeWeekOverview } from './homeWeekOverview.mjs'
import { ugeLinje } from '../enkel/enkelFremgang.mjs'

// Ordre 3687: fetchProgram (athlete/laesninger.js) låser næste uge op tidligt, når kalenderugen er fuldt logget,
// og henter så kun sæt for næste uges øvelser. Ugelinjen må ikke tælle kalenderugen mod de sæt.
const now = new Date('2026-12-11T12:00:00Z')
const athlete = { id: 'synthetic-athlete' }
const week = (id, start_date, prefix) => ({ id, athlete_id: athlete.id, start_date,
  sessions: [0, 1, 2].map(i => ({ id: `${prefix}s${i}`, title: `Syntetisk pas ${i}`, weekday: i,
    exercises: [{ id: `${prefix}e${i}`, name: 'Syntetisk øvelse', sets: 1 }] })) })
const kalenderUge = week('synthetic-week-50', '2026-12-07', 'a')
const naesteUge = week('synthetic-week-51', '2026-12-14', 'b')
const props = { enabled: true, athlete, now, allWeeks: [kalenderUge, naesteUge], currentWeek: naesteUge,
  exerciseLogs: [] }

test('3687: tidligt oplåst næste uge giver ingen forkert "0 af 3" for den fuldt loggede kalenderuge', () => {
  assert.equal(homeWeekOverview(props), null)
  assert.equal(ugeLinje(props), null)
})

test('3687: samme uge og sæt giver stadig linjen', () => {
  const logs = [0, 1, 2].map(i => ({ athlete_id: athlete.id, exercise_id: `ae${i}`, set_number: 1,
    logged_at: '2026-12-09T10:00:00Z' }))
  assert.equal(homeWeekOverview({ ...props, currentWeek: kalenderUge, exerciseLogs: logs }).line, 'Ugen: 3 af 3 pas')
})
